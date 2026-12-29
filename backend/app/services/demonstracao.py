"""A loja de demonstração: como se sabe que é uma, a entrada sem senha e o que ninguém muda nela. Ela só existe com duas coisas juntas: a configuração e a marca no próprio banco. Uma loja de verdade não tem a marca, e nada daqui funciona nela."""
from collections import deque
from datetime import datetime, timedelta
from math import ceil

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlmodel.ext.asyncio.session import AsyncSession

from app.config import get_settings
from app.deps import da_loja
from app.models import Perfil, User
from app.models.base import agora
from app.schemas.auth import Sessao
from app.security import create_access_token
from app.services.auth import descrever

FRASE = "Nada foi gravado: na demonstração ninguém muda os dados da loja, as pessoas nem as senhas. No sistema de verdade, o dono pode."
# Um comentário na tabela das lojas, com o número da que é inventada. Não pede migração, nasce e some na mesma transação que a loja, e vai junto no backup.
MARCA = "loja de demonstração "
LIMITE_DE_ENTRADAS, JANELA = 120, timedelta(minutes=1)
# As últimas entradas, de todos juntos, só na memória e sem dizer de quem: nada de quem visita é guardado.
_entradas: deque[datetime] = deque(maxlen=LIMITE_DE_ENTRADAS)


async def ler_marca(session: AsyncSession) -> int | None:
    """O número da loja de demonstração deste banco, esteja a configuração ligada ou não."""
    marcada = text("SELECT id FROM lojas WHERE CAST(:marca AS text) || id = obj_description('lojas'::regclass, 'pg_class')")
    return (await session.exec(marcada, params={"marca": MARCA})).scalar_one_or_none()


async def por_marca(session: AsyncSession, loja_id: int) -> None:
    """Só `semear --demonstracao` e a volta ao início chamam, com a loja que acabaram de criar num banco vazio."""
    await session.exec(text(f"COMMENT ON TABLE lojas IS '{MARCA}{int(loja_id)}'"))


async def achar_loja(session: AsyncSession) -> int | None:
    """O número dela, ou nada: sem a configuração, este banco é o de uma loja comum."""
    return await ler_marca(session) if get_settings().demonstracao else None


async def recusar_mudanca(session: AsyncSession) -> None:
    if await achar_loja(session) is not None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=FRASE)


def _conferir_espera() -> None:
    """A recusa não entra na conta: insistir não aumenta a espera."""
    instante = agora()
    if len(_entradas) == LIMITE_DE_ENTRADAS and (falta := _entradas[0] + JANELA - instante) > timedelta(0):
        segundos = ceil(falta.total_seconds())
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=f"Muita gente entrou agora. Espere {segundos} segundos e toque de novo.", headers={"Retry-After": str(segundos)})
    _entradas.append(instante)


async def abrir_sessao(session: AsyncSession, perfil: Perfil) -> Sessao:
    """A sessão da pessoa da demonstração que tem este perfil. Nunca a de outra loja, nem a de quem não é da demonstração."""
    loja_id = await achar_loja(session)
    if loja_id is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    _conferir_espera()
    usuario = (await session.exec(da_loja(User, loja_id).where(User.perfil == perfil, User.ativo).order_by(User.id).limit(1))).first()
    if usuario is None:
        # A volta ao início acabou entre as duas consultas: esta loja já não existe.
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="A demonstração acabou de voltar ao início. Toque de novo para entrar.")
    return Sessao(**(await descrever(session, usuario)).model_dump(), token=create_access_token(usuario.id, usuario.versao_da_sessao))
