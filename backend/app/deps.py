"""Quem está chamando e de qual loja. Toda rota de negócio depende de `get_contexto`."""
from dataclasses import dataclass

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session
from app.models import User
from app.security import TokenError, decode_access_token

_bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class Contexto:
    usuario: User
    loja_id: int


def _sem_sessao(detalhe: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=detalhe, headers={"WWW-Authenticate": "Bearer"})


async def get_contexto(
    credenciais: HTTPAuthorizationCredentials | None = Depends(_bearer),
    session: AsyncSession = Depends(get_session),
) -> Contexto:
    if credenciais is None:
        raise _sem_sessao("Entre no sistema para continuar")
    try:
        usuario_id = decode_access_token(credenciais.credentials)
    except TokenError:
        raise _sem_sessao("Sessão inválida ou vencida") from None
    usuario = await session.get(User, usuario_id)
    if usuario is None or not usuario.ativo:
        raise _sem_sessao("Sessão inválida ou vencida")
    # A loja vem sempre do cadastro do usuário, nunca de um campo enviado pelo navegador.
    return Contexto(usuario=usuario, loja_id=usuario.loja_id)
