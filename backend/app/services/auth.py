"""Quem pode entrar no sistema."""
import asyncio
import hashlib
import hmac
from datetime import timedelta
from math import ceil

from fastapi import HTTPException, status
from sqlalchemy import ColumnElement, and_, delete, func, update
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.config import get_settings
from app.deps import Contexto, sem_sessao
from app.models import RefusedLogin, Store, User
from app.models.base import agora
from app.schemas.auth import Eu, Sessao, TrocarSenha
from app.security import create_access_token, hash_password, verify_password

# Conferida quando o e-mail não existe, para a resposta dar o mesmo trabalho que a de uma senha errada.
_SENHA_DE_NINGUEM = hash_password("ninguém")
# Com este tanto de recusas dentro da janela, o e-mail espera.
LIMITE_DE_RECUSAS = 5
JANELA = timedelta(minutes=15)


async def descrever(session: AsyncSession, usuario: User) -> Eu:
    loja = await session.get(Store, usuario.loja_id)
    return Eu(nome=usuario.nome, perfil=usuario.perfil, loja=loja.nome if loja else "")


def _resumir(email: str) -> str:
    """O que se guarda no lugar do e-mail. Leva o segredo da API, para quem ler o banco não descobrir o texto testando palavras, e um prefixo, para o resumo nunca servir de assinatura de uma sessão."""
    return hmac.new(get_settings().jwt_secret.encode(), f"entrada:{email}".encode(), hashlib.sha256).hexdigest()


async def _apagar_recusas(session: AsyncSession, quais: ColumnElement[bool]) -> None:
    # Pula a linha que outra tentativa já está apagando: assim uma nunca espera pela outra.
    livres = select(RefusedLogin.id).where(quais).with_for_update(skip_locked=True)
    await session.exec(delete(RefusedLogin).where(RefusedLogin.id.in_(livres)))


async def _conferir_espera(session: AsyncSession, resumo: str) -> None:
    """Responde 429 ao e-mail que chegou ao limite, tenha cadastro ou não. A recusa daqui não entra na conta: insistir não aumenta a espera."""
    # Uma tentativa por vez para cada e-mail, da contagem até a gravação, com a senha conferida no meio: dez ao mesmo tempo não testam dez senhas.
    # A trava é pelo resumo, porque o e-mail pode não ter linha nenhuma. O custo: cada uma espera as da frente, com uma conexão do banco na mão.
    await session.exec(select(func.pg_advisory_xact_lock(func.hashtextextended(resumo, 0))))
    # A hora é lida depois da trava: quem esperou por ela conta o tempo de agora.
    instante = agora()
    await _apagar_recusas(session, RefusedLogin.criado_em <= instante - JANELA)
    do_email = select(RefusedLogin.criado_em).where(RefusedLogin.email_resumo == resumo, RefusedLogin.criado_em > instante - JANELA)
    recusas = (await session.exec(do_email.order_by(RefusedLogin.criado_em))).all()
    if len(recusas) < LIMITE_DE_RECUSAS:
        return
    # Grava a limpeza e solta a trava antes de responder.
    await session.commit()
    segundos = ceil((recusas[-LIMITE_DE_RECUSAS] + JANELA - instante).total_seconds())
    minutos = ceil(segundos / 60)
    detalhe = f"Muitas tentativas. Tente de novo em {minutos} {'minuto' if minutos == 1 else 'minutos'}."
    raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=detalhe, headers={"Retry-After": str(segundos)})


async def conferir_senha(session: AsyncSession, email: str, senha: str) -> User | None:
    """O usuário, ou None se o e-mail não existe, a senha está errada ou o acesso foi desativado. A recusa entra na conta do e-mail, venha da entrada ou de um cancelamento; depois de recusas demais, nem confere a senha. Grava a conta antes de voltar: só se chama sem nada por gravar e sem nenhuma trava na mão."""
    email = email.strip().lower()
    resumo = _resumir(email)
    await _conferir_espera(session, resumo)
    # A única consulta sem filtro de loja: antes de entrar ainda não se sabe de qual loja a pessoa é.
    usuario = (await session.exec(select(User).where(User.email == email))).first()
    guardada = usuario.senha_hash if usuario else _SENHA_DE_NINGUEM
    # Conferir senha é lento de propósito; roda à parte para não segurar os outros pedidos.
    confere = await asyncio.to_thread(verify_password, senha, guardada)
    if usuario is None or usuario.id is None or not confere or not usuario.ativo:
        session.add(RefusedLogin(email_resumo=resumo, criado_em=agora()))
        await session.commit()
        return None
    await _apagar_recusas(session, RefusedLogin.email_resumo == resumo)
    await session.commit()
    return usuario


async def abrir_sessao(session: AsyncSession, email: str, senha: str) -> Sessao | None:
    """Devolve a sessão, ou None quando a senha não confere."""
    usuario = await conferir_senha(session, email, senha)
    if usuario is None:
        return None
    return await _montar_sessao(session, usuario)


async def _montar_sessao(session: AsyncSession, usuario: User) -> Sessao:
    # A versão é a lida junto com a senha conferida: se ela trocou enquanto isso, esta sessão já nasce sem valer.
    eu = await descrever(session, usuario)
    return Sessao(**eu.model_dump(), token=create_access_token(usuario.id, usuario.versao_da_sessao))


async def embaralhar(senha: str) -> str:
    """É lento de propósito: roda à parte, para não segurar os outros pedidos, e antes de a gravação prender alguma linha."""
    return await asyncio.to_thread(hash_password, senha)


async def gravar_senha(session: AsyncSession, quem: ColumnElement[bool], senha_hash: str) -> User | None:
    """Troca a senha de quem atende à condição, derruba as sessões abertas com a antiga e acaba com a espera de quem errou demais. None quando ninguém atende."""
    # A conta é feita no banco: duas trocas ao mesmo tempo contam as duas.
    troca = update(User).where(quem).values(senha_hash=senha_hash, versao_da_sessao=User.versao_da_sessao + 1).returning(User)
    usuario = (await session.exec(troca, execution_options={"synchronize_session": False, "populate_existing": True})).scalar_one_or_none()
    if usuario is not None:
        await _apagar_recusas(session, RefusedLogin.email_resumo == _resumir(usuario.email))
    await session.commit()
    return usuario


async def trocar_a_propria_senha(session: AsyncSession, contexto: Contexto, dados: TrocarSenha) -> Sessao:
    """Troca a senha de quem está dentro e devolve a sessão nova, a única que continua valendo."""
    usuario = await conferir_senha(session, contexto.usuario.email, dados.senha_atual)
    if usuario is None:
        # Não é 401: quem errou a senha atual continua dentro.
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="A senha atual não confere, e nada mudou. Confira e tente de novo.")
    # Se outra pessoa trocou a senha ou o acesso depois da conferência, vale o que ela fez, e esta sessão já terminou.
    ainda_a_mesma = and_(User.id == usuario.id, User.versao_da_sessao == usuario.versao_da_sessao)
    trocado = await gravar_senha(session, ainda_a_mesma, await embaralhar(dados.senha_nova))
    if trocado is None:
        raise sem_sessao()
    return await _montar_sessao(session, trocado)
