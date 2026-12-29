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


def create_access_token(usuario_id: int, versao: int = 0, agora: datetime | None = None) -> str:
    """`versao` é a do usuário quando a senha dele foi conferida. Esquecê-la só faz a sessão não valer para quem já trocou de senha."""
    expira = (agora or datetime.now(UTC)) + VALIDADE
    return jwt.encode({"sub": str(usuario_id), "versao": versao, "exp": expira}, get_settings().jwt_secret, algorithm=ALGORITMO)


def decode_access_token(token: str) -> tuple[int, int]:
    """O número do usuário e a versão da sessão. A de antes de existir a versão não a traz, e vale como a primeira."""
    try:
        dados = jwt.decode(token, get_settings().jwt_secret, algorithms=[ALGORITMO], options={"require": ["exp", "sub"]})
        return int(dados["sub"]), dados.get("versao", 0)
    except (jwt.PyJWTError, ValueError) as erro:
        raise TokenError(str(erro)) from erro
