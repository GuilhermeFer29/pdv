"""Regras dos dados da loja e de quem trabalha nela."""
import asyncio

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.config import get_settings
from app.deps import Contexto, buscar_da_loja, da_loja
from app.models import Store, User
from app.schemas.loja import LojaDados, UsuarioCriar
from app.security import hash_password
from app.services.demonstracao import ler_marca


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
    return list((await session.exec(da_loja(User, loja_id).order_by(User.nome, User.id))).all())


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
    # Uma loja criada por vez: a demonstração, que pega a mesma trava, nunca nasce ao lado de outra.
    await session.exec(text("LOCK TABLE lojas IN SHARE ROW EXCLUSIVE MODE"))
    if get_settings().demonstracao or await ler_marca(session) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Este banco é o da demonstração, e uma loja de verdade não se mistura com ela")
    loja = Store(**dados.model_dump())
    session.add(loja)
    await session.flush()
    return await criar_usuario(session, loja.id, dono)


async def desativar_usuario(session: AsyncSession, contexto: Contexto, usuario_id: int) -> User:
    if usuario_id == contexto.usuario.id:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Você não pode desativar o seu próprio acesso")
    usuario = await buscar_da_loja(session, User, usuario_id, contexto.loja_id, "Usuário não encontrado")
    usuario.ativo = False
    await session.commit()
    return usuario
