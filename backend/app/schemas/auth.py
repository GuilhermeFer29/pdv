"""O que entra e o que sai nas rotas de entrada no sistema."""
from pydantic import BaseModel, Field

from app.models import Perfil


class Entrar(BaseModel):
    email: str = Field(max_length=254)
    senha: str = Field(max_length=128)


class Eu(BaseModel):
    nome: str
    perfil: Perfil
    loja: str


class Sessao(Eu):
    token: str
