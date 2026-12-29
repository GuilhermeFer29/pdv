"""O livro do estoque. O saldo de um produto é sempre a soma das linhas, nunca um número guardado. Uma linha nunca é alterada nem apagada: erro se corrige com outro movimento."""
from datetime import datetime
from enum import StrEnum

from sqlalchemy import BigInteger
from sqlmodel import Field, SQLModel

from app.models.base import agora, coluna_de_data


class TipoMovimento(StrEnum):
    ENTRADA = "entrada"
    PERDA = "perda"
    CONTAGEM = "contagem"
    # Escrita pelo pedido que entra, e não por alguém.
    VENDA = "venda"
    # Escrita pelo pedido cancelado: desfaz a venda dele.
    CANCELAMENTO = "cancelamento"


class StockMovement(SQLModel, table=True):
    __tablename__ = "movimentos_de_estoque"

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    produto_id: int = Field(foreign_key="produtos.id", index=True)
    tipo: TipoMovimento
    # Em milésimos da unidade do produto: positiva quando entra, negativa quando sai. Coluna das grandes: a diferença de uma contagem pode passar do maior lançamento.
    quantidade: int = Field(sa_type=BigInteger)
    # Vazio quando quem lançou não disse o motivo.
    motivo: str = Field(max_length=200)
    # Quem lançou: vem da sessão, nunca do pedido.
    usuario_id: int = Field(foreign_key="usuarios.id")
    # O pedido que gastou ou que foi cancelado. Nulo no que alguém lançou.
    pedido_id: int | None = Field(default=None, foreign_key="pedidos.id", index=True)
    criado_em: datetime = Field(default_factory=agora, sa_column=coluna_de_data())
