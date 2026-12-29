"""Regras dos dados da loja e de quem trabalha nela."""
import asyncio

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import Contexto, buscar_da_loja, da_loja, no_dicionario
from app.models import Perfil, Store, User
from app.schemas.loja import LojaDados, UsuarioCriar
from app.security import hash_password
from app.services.auth import gravar_senha
from app.services.caixa import segurar

NAO_ACHOU = "Usuário não encontrado"


def _email_repetido() -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Já existe um usuário com esse e-mail")


async def ver_loja(session: AsyncSession, loja_id: int) -> Store:
    # A tabela de lojas não tem `loja_id`: a chave buscada é a própria loja de quem entrou.
    loja = await session.get(Store, loja_id)
    if loja is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Loja não encontrada")
    return loja


async def alterar_loja(session: AsyncSession, loja_id: int, dados: LojaDados) -> Store:
    loja = await ver_loja(session, loja_id)
    loja.nome, loja.minutos_atraso = dados.nome, dados.minutos_atraso
    await session.commit()
    return loja


async def listar_usuarios(session: AsyncSession, loja_id: int) -> list[User]:
    return list((await session.exec(da_loja(User, loja_id).order_by(no_dicionario(User.nome), User.id))).all())


async def criar_usuario(session: AsyncSession, loja_id: int, dados: UsuarioCriar) -> User:
    # Guardado em minúsculas, que é como a entrada procura.
    email = dados.email.lower()
    # Sem `da_loja` de propósito: o e-mail é o login, então não pode se repetir em loja nenhuma.
    if (await session.exec(select(User.id).where(User.email == email))).first() is not None:
        raise _email_repetido()
    # Embaralhar senha é lento de propósito; roda à parte para não segurar os outros pedidos.
    senha_hash = await asyncio.to_thread(hash_password, dados.senha)
    usuario = User(loja_id=loja_id, nome=dados.nome, email=email, senha_hash=senha_hash, perfil=dados.perfil)
    session.add(usuario)
    try:
        await session.commit()
    except IntegrityError:
        # Dois cadastros do mesmo e-mail ao mesmo tempo: o banco só aceita o primeiro.
        await session.rollback()
        raise _email_repetido() from None
    return usuario


async def criar_loja(session: AsyncSession, dados: LojaDados, dono: UsuarioCriar) -> User:
    """A loja e o dono dela, os dois ou nenhum. Nenhuma tela chama: é de quem instala o sistema."""
    loja = Store(**dados.model_dump())
    session.add(loja)
    await session.flush()
    return await criar_usuario(session, loja.id, dono)


async def criar_senha(session: AsyncSession, contexto: Contexto, usuario_id: int, senha: str) -> User:
    if usuario_id == contexto.usuario.id:
        # Senão, quem achasse o computador do dono aberto tomaria o acesso dele.
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Para trocar a sua própria senha, envie também a atual")
    usuario = await buscar_da_loja(session, User, usuario_id, contexto.loja_id, NAO_ACHOU)
    await gravar_senha(session, User.id == usuario.id, senha)
    return usuario


async def _mudar_acesso(session: AsyncSession, contexto: Contexto, usuario_id: int, ativo: bool) -> User:
    usuario = await segurar(session, User, usuario_id, contexto.loja_id, NAO_ACHOU)
    # Quem já está assim fica como está, com a sessão que tiver.
    if usuario.ativo is not ativo:
        usuario.ativo = ativo
        usuario.versao_da_sessao += 1
    await session.commit()
    return usuario


async def desativar_usuario(session: AsyncSession, contexto: Contexto, usuario_id: int) -> User:
    if usuario_id == contexto.usuario.id:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Você não pode desativar o seu próprio acesso")
    # Segura os donos ativos antes da pessoa, na ordem do número: de dois que se desativam ao mesmo tempo, o segundo espera aqui e já não encontra a si mesmo.
    donos = da_loja(User, contexto.loja_id).where(User.perfil == Perfil.DONO, User.ativo).order_by(User.id).with_for_update(key_share=True)
    if [dono.id for dono in (await session.exec(donos)).all()] == [usuario_id]:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Este é o único dono ativo da loja, e continua com o acesso. Cadastre outro dono antes de desativar este")
    return await _mudar_acesso(session, contexto, usuario_id, ativo=False)


async def reativar_usuario(session: AsyncSession, contexto: Contexto, usuario_id: int) -> User:
    return await _mudar_acesso(session, contexto, usuario_id, ativo=True)
