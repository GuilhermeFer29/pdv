"""Senhas e sessões. Nenhum outro arquivo embaralha senha nem assina sessão."""
from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError

from app.config import get_settings

ALGORITMO = "HS256"
# Um turno de trabalho: a pessoa entra uma vez por dia.
VALIDADE = timedelta(hours=12)
_hasher = PasswordHasher()


class TokenError(Exception):
    """Sessão ausente, falsa ou vencida."""


def hash_password(senha: str) -> str:
    return _hasher.hash(senha)


def verify_password(senha: str, senha_hash: str) -> bool:
    try:
        return _hasher.verify(senha_hash, senha)
    # ValueError cobre o texto guardado que nem chega a ser uma senha embaralhada.
    except (VerificationError, ValueError):
        return False


def create_access_token(usuario_id: int, agora: datetime | None = None) -> str:
    expira = (agora or datetime.now(UTC)) + VALIDADE
    return jwt.encode({"sub": str(usuario_id), "exp": expira}, get_settings().jwt_secret, algorithm=ALGORITMO)


def decode_access_token(token: str) -> int:
    try:
        dados = jwt.decode(token, get_settings().jwt_secret, algorithms=[ALGORITMO], options={"require": ["exp", "sub"]})
        return int(dados["sub"])
    except (jwt.PyJWTError, ValueError) as erro:
        raise TokenError(str(erro)) from erro
