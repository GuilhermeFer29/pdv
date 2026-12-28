"""O que entra e o que sai nas rotas de entrada no sistema."""
from pydantic import BaseModel, Field

from app.models import Perfil
from app.schemas.base import Texto


class Entrar(BaseModel):
    email: Texto = Field(max_length=254)
    senha: Texto = Field(max_length=128)


class Eu(BaseModel):
    nome: str
    perfil: Perfil
    loja: str


class Sessao(Eu):
    token: str
