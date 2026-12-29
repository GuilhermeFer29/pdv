"""Regras dos dados da loja e de quem trabalha nela."""
from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.config import get_settings
from app.deps import Contexto, buscar_da_loja, da_loja, no_dicionario, sem_sessao
from app.models import Perfil, Store, User
from app.schemas.loja import LojaDados, UsuarioCriar
from app.services.auth import embaralhar, gravar_senha
from app.services.caixa import segurar
from app.services.demonstracao import ler_marca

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


async def _segurar_donos(session: AsyncSession, contexto: Contexto) -> None:
    """Segura os donos ativos até o fim da gravação e confere de novo quem pede: outro dono pode ter tirado o acesso dele, ou trocado a senha, com o pedido já a caminho."""
    # Sempre na ordem do número, e antes de qualquer outra pessoa: assim dois donos não ficam presos à espera um do outro. Só as colunas, porque a pessoa inteira viria da memória.
    donos = da_loja(User, contexto.loja_id).where(User.perfil == Perfil.DONO, User.ativo).order_by(User.id).with_for_update(key_share=True).with_only_columns(User.id, User.versao_da_sessao)
    if (contexto.usuario.id, contexto.usuario.versao_da_sessao) not in [tuple(dono) for dono in (await session.exec(donos)).all()]:
        raise sem_sessao()


async def criar_usuario(session: AsyncSession, loja_id: int, dados: UsuarioCriar, pedido_por: Contexto | None = None) -> User:
    """`pedido_por` é o dono que cadastra. Só os comandos de quem instala o sistema não têm um."""
    # Guardado em minúsculas, que é como a entrada procura.
    email = dados.email.lower()
    # Sem `da_loja` de propósito: o e-mail é o login, então não pode se repetir em loja nenhuma.
    if (await session.exec(select(User.id).where(User.email == email))).first() is not None:
        raise _email_repetido()
    senha_hash = await embaralhar(dados.senha)
    if pedido_por:
        await _segurar_donos(session, pedido_por)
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
    # Uma loja criada por vez: a demonstração, que pega a mesma trava, nunca nasce ao lado de outra.
    await session.exec(text("LOCK TABLE lojas IN SHARE ROW EXCLUSIVE MODE"))
    if get_settings().demonstracao or await ler_marca(session) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Este banco é o da demonstração, e uma loja de verdade não se mistura com ela")
    loja = Store(**dados.model_dump())
    session.add(loja)
    await session.flush()
    return await criar_usuario(session, loja.id, dono)


async def criar_senha(session: AsyncSession, contexto: Contexto, usuario_id: int, senha: str) -> User:
    if usuario_id == contexto.usuario.id:
        # Senão, quem achasse o computador do dono aberto tomaria o acesso dele.
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Para trocar a sua própria senha, envie também a atual")
    usuario = await buscar_da_loja(session, User, usuario_id, contexto.loja_id, NAO_ACHOU)
    senha_hash = await embaralhar(senha)
    await _segurar_donos(session, contexto)
    await gravar_senha(session, User.id == usuario.id, senha_hash)
    return usuario


async def _mudar_acesso(session: AsyncSession, contexto: Contexto, usuario_id: int, ativo: bool) -> User:
    await _segurar_donos(session, contexto)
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
    # Quem pede é um dono ativo e não desativa a si mesmo: a loja sempre fica com um.
    return await _mudar_acesso(session, contexto, usuario_id, ativo=False)


async def reativar_usuario(session: AsyncSession, contexto: Contexto, usuario_id: int) -> User:
    return await _mudar_acesso(session, contexto, usuario_id, ativo=True)
