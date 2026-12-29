"""O que entra e o que sai nas rotas de entrada no sistema."""
from typing import Annotated

from pydantic import BaseModel, Field

from app.models import Perfil
from app.schemas.base import Texto

# Vale para toda senha que nasce: a inicial, a que o dono cria e a que ele troca.
SenhaNova = Annotated[Texto, Field(min_length=8, max_length=128)]


class Entrar(BaseModel):
    email: Texto = Field(max_length=254)
    senha: Texto = Field(max_length=128)


# Só o perfil: com qualquer outro campo, como um e-mail, a demonstração recusa.
class VerComo(BaseModel, extra="forbid"):
    perfil: Perfil


class CriarSenha(BaseModel):
    senha: SenhaNova


class TrocarSenha(BaseModel):
    senha_atual: Texto = Field(max_length=128)
    senha_nova: SenhaNova


class Eu(BaseModel):
    nome: str
    perfil: Perfil
    loja: str


class Sessao(Eu):
    token: str
