"""O que entra e o que sai nas rotas de entrada no sistema."""
from pydantic import BaseModel, Field

from app.models import Perfil
from app.schemas.base import Texto


class Entrar(BaseModel):
    email: Texto = Field(max_length=254)
    senha: Texto = Field(max_length=128)


# Só o perfil: com qualquer outro campo, como um e-mail, a demonstração recusa.
class VerComo(BaseModel, extra="forbid"):
    perfil: Perfil


class Eu(BaseModel):
    nome: str
    perfil: Perfil
    loja: str


class Sessao(Eu):
    token: str
