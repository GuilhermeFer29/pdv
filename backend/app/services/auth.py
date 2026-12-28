"""Quem pode entrar no sistema."""
import asyncio

from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.models import Store, User
from app.schemas.auth import Eu, Sessao
from app.security import create_access_token, hash_password, verify_password

# Conferida quando o e-mail não existe, para a resposta dar o mesmo trabalho que a de uma senha errada.
_SENHA_DE_NINGUEM = hash_password("ninguém")


async def descrever(session: AsyncSession, usuario: User) -> Eu:
    loja = await session.get(Store, usuario.loja_id)
    return Eu(nome=usuario.nome, perfil=usuario.perfil, loja=loja.nome if loja else "")


async def abrir_sessao(session: AsyncSession, email: str, senha: str) -> Sessao | None:
    """Devolve a sessão, ou None se o e-mail não existe, a senha está errada ou o acesso foi desativado."""
    # A única consulta sem filtro de loja: antes de entrar ainda não se sabe de qual loja a pessoa é.
    usuario = (await session.exec(select(User).where(User.email == email.strip().lower()))).first()
    guardada = usuario.senha_hash if usuario else _SENHA_DE_NINGUEM
    # Conferir senha é lento de propósito; roda à parte para não segurar os outros pedidos.
    confere = await asyncio.to_thread(verify_password, senha, guardada)
    if usuario is None or usuario.id is None or not confere or not usuario.ativo:
        return None
    eu = await descrever(session, usuario)
    return Sessao(**eu.model_dump(), token=create_access_token(usuario.id))
