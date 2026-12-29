"""O que entra e o que sai nas rotas do estoque. Quantidade sempre em milésimos da unidade do produto."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.models import TipoMovimento, Unidade
from app.schemas.base import Aparado
from app.schemas.produtos import Quantidade


class EntradaDados(BaseModel):
    produto_id: int = Field(strict=True)
    quantidade: Quantidade
    motivo: Aparado = Field(default="", max_length=200)


class PerdaDados(EntradaDados):
    # A perda pede motivo: quem lê o livro depois precisa saber por que saiu.
    motivo: Aparado = Field(min_length=1, max_length=200)


class ContagemDados(EntradaDados):
    # O total que a pessoa contou na prateleira, que pode ser zero. Só número inteiro: `true` ou "5" não viram contagem.
    quantidade: int = Field(ge=0, le=999_999_999, strict=True)


# Sem `loja_id`: a loja nunca sai na resposta.
class MovimentoSaida(BaseModel):
    id: int
    produto_id: int
    tipo: TipoMovimento
    # Com sinal: positiva quando entrou, negativa quando saiu. Na contagem, a diferença para o saldo que havia.
    quantidade: int
    motivo: str
    # O nome de quem lançou.
    registrado_por: str
    # Só no que um pedido escreveu: a venda, o cancelamento e a perda do lanche já feito.
    pedido_id: int | None
    # O número dele no dia, que é o que se diz ao cliente.
    pedido_numero: int | None = None
    criado_em: datetime


class SaldoSaida(BaseModel):
    produto_id: int
    nome: str
    categoria_id: int | None
    unidade: Unidade
    saldo: int
    estoque_minimo: int
    # `sem_contagem` é o produto que nunca teve movimento: ainda não é controlado, e não está esgotado.
    situacao: Literal["ok", "acabando", "esgotado", "sem_contagem"]
