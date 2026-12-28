"""O que entra e o que sai nas rotas de clientes."""
import re
from typing import Annotated

from pydantic import AfterValidator, BaseModel, Field

from app.schemas.base import Aparado, Texto

# O que pode vir entre os algarismos: espaços, parênteses, ponto, barra, mais, traços e as marcas invisíveis de um número copiado do WhatsApp.
_PONTUACAO = re.compile(r"[\s().+/\-\u2010-\u2015\u200e\u200f\u202a-\u202e\u2066-\u2069]")
# DDD, que não tem zero, e número: o celular tem nove algarismos e começa com 9, o fixo tem oito e não começa com 9.
_TELEFONE = "[1-9]{2}(?:9[0-9]{8}|[2-8][0-9]{7})"
# 55 também é um DDD: só é código do país quando depois dele vem um telefone inteiro.
_PAIS = re.compile(f"^55(?={_TELEFONE}$)")


def limpar_telefone(valor: str) -> str:
    """Tira a pontuação e o código do país de um telefone, inteiro ou em pedaço. Letra e outros símbolos ficam: com eles, não é telefone."""
    return _PAIS.sub("", _PONTUACAO.sub("", valor))


def _conferir_telefone(valor: str) -> str:
    telefone = limpar_telefone(valor)
    # Com "+" vem o código do país: só o do Brasil e o telefone inteiro. Senão, um algarismo esquecido viraria um telefone de outro DDD.
    if not re.fullmatch(_TELEFONE, telefone) or ("+" in valor and telefone == _PONTUACAO.sub("", valor)):
        raise ValueError("Digite o telefone com DDD. Celular tem 9 algarismos depois do DDD, e começa com 9; fixo tem 8")
    return telefone


class EnderecoDados(BaseModel):
    logradouro: Aparado = Field(min_length=1, max_length=120)
    numero: Aparado = Field(min_length=1, max_length=10)
    bairro: Aparado = Field(min_length=1, max_length=60)
    complemento: Aparado = Field(default="", max_length=60)
    referencia: Aparado = Field(default="", max_length=120)


class EnderecoSaida(BaseModel):
    logradouro: str
    numero: str
    bairro: str
    complemento: str
    referencia: str


class ClienteDados(BaseModel):
    nome: Aparado = Field(min_length=1, max_length=120)
    telefone: Annotated[Texto, AfterValidator(_conferir_telefone)]
    observacao: Aparado = Field(default="", max_length=300)
    # Vem sempre, mesmo vazia: alterar troca os endereços inteiros, e uma lista esquecida não apaga todos.
    enderecos: list[EnderecoDados] = Field(max_length=5)


# Sem `loja_id`: a loja nunca sai na resposta.
class ClienteSaida(BaseModel):
    id: int
    nome: str
    telefone: str
    observacao: str
    enderecos: list[EnderecoSaida]
