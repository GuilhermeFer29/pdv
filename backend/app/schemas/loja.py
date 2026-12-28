"""O que entra e o que sai nas rotas da loja e dos usuários."""
from typing import Annotated

from email_validator import EmailNotValidError, validate_email
from pydantic import AfterValidator, BaseModel, BeforeValidator, Field

from app.models import Perfil
from app.schemas.base import Texto


def _aparar(valor: object) -> object:
    return valor.strip() if isinstance(valor, str) else valor


def _conferir_email(valor: str) -> str:
    try:
        normalizado = validate_email(valor, check_deliverability=False).normalized
    except EmailNotValidError:
        normalizado = None
    # Recusa também o e-mail que a biblioteca reescreve (acento, domínio): a entrada procura o que foi digitado e não o acharia.
    if normalizado is None or normalizado.lower() != valor.lower():
        # Mensagem fixa: a da biblioteca repete pedaços do que foi enviado.
        raise ValueError("E-mail inválido")
    return normalizado


# Os espaços das pontas saem antes da conferência de tamanho: um nome só de espaços é um nome vazio.
Aparado = Annotated[Texto, BeforeValidator(_aparar)]
Email = Annotated[Aparado, AfterValidator(_conferir_email)]


class LojaDados(BaseModel):
    nome: Aparado = Field(min_length=2, max_length=120)
    # Só número inteiro: `true` ou "20" não viram minutos.
    minutos_atraso: int = Field(ge=1, le=240, strict=True)


class LojaSaida(BaseModel):
    nome: str
    minutos_atraso: int


class UsuarioCriar(BaseModel):
    nome: Aparado = Field(min_length=2, max_length=120)
    email: Email = Field(max_length=254)
    senha: Texto = Field(min_length=8, max_length=128)
    perfil: Perfil


# Sem senha: nem a embaralhada sai da API.
class UsuarioSaida(BaseModel):
    id: int
    nome: str
    email: str
    perfil: Perfil
    ativo: bool
