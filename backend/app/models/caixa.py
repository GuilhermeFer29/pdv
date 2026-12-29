"""O caixa, as sangrias e os suprimentos dele, e os pagamentos dos pedidos. Nenhuma linha é apagada, e um caixa fechado não muda mais."""
from datetime import datetime
from enum import StrEnum
from uuid import UUID

from sqlalchemy import BigInteger, Index, UniqueConstraint, text
from sqlmodel import Field, SQLModel

from app.models.base import agora, coluna_de_data


class FormaPagamento(StrEnum):
    DINHEIRO = "dinheiro"
    PIX = "pix"
    DEBITO = "debito"
    CREDITO = "credito"


class TipoMovimentoCaixa(StrEnum):
    # A sangria tira dinheiro da gaveta; o suprimento põe.
    SANGRIA = "sangria"
    SUPRIMENTO = "suprimento"
    # Escrita pelo pedido cancelado, e não por alguém: o que ele tinha recebido volta ao cliente.
    DEVOLUCAO = "devolucao"


class CashRegister(SQLModel, table=True):
    """Do momento em que abre até fechar. As colunas que podem ser nulas são preenchidas todas juntas, no fechamento, e guardam a conta como estava na hora."""

    __tablename__ = "caixas"
    # A garantia de um caixa aberto por loja é do banco: vale também para duas aberturas ao mesmo tempo.
    __table_args__ = (Index("caixas_um_aberto_por_loja", "loja_id", unique=True, postgresql_where=text("fechado_em IS NULL")),)

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    # O dinheiro que já estava na gaveta.
    fundo_centavos: int = Field(sa_type=BigInteger)
    aberto_por: int = Field(foreign_key="usuarios.id")
    aberto_em: datetime = Field(default_factory=agora, sa_column=coluna_de_data())
    fechado_por: int | None = Field(default=None, foreign_key="usuarios.id")
    fechado_em: datetime | None = Field(default=None, sa_column=coluna_de_data(obrigatoria=False))
    contado_centavos: int | None = Field(default=None, sa_type=BigInteger)
    esperado_centavos: int | None = Field(default=None, sa_type=BigInteger)
    # O contado menos o esperado: negativa quando falta dinheiro.
    diferenca_centavos: int | None = Field(default=None, sa_type=BigInteger)
    dinheiro_centavos: int | None = Field(default=None, sa_type=BigInteger)
    pix_centavos: int | None = Field(default=None, sa_type=BigInteger)
    debito_centavos: int | None = Field(default=None, sa_type=BigInteger)
    credito_centavos: int | None = Field(default=None, sa_type=BigInteger)
    sangrias_centavos: int | None = Field(default=None, sa_type=BigInteger)
    suprimentos_centavos: int | None = Field(default=None, sa_type=BigInteger)
    pedidos_a_receber: int | None = None
    # O que voltou ao cliente em cada forma. Zero até o fechamento, e nos caixas que fecharam antes de existir devolução.
    devolvido_dinheiro_centavos: int = Field(default=0, sa_type=BigInteger)
    devolvido_pix_centavos: int = Field(default=0, sa_type=BigInteger)
    devolvido_debito_centavos: int = Field(default=0, sa_type=BigInteger)
    devolvido_credito_centavos: int = Field(default=0, sa_type=BigInteger)


class CashMovement(SQLModel, table=True):
    __tablename__ = "movimentos_de_caixa"
    __table_args__ = (UniqueConstraint("loja_id", "identificador"),)

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    caixa_id: int = Field(foreign_key="caixas.id", index=True)
    # Criado no aparelho que enviou, para o reenvio não valer duas vezes.
    identificador: UUID
    tipo: TipoMovimentoCaixa
    # Sempre positivo: quem diz se entrou ou saiu é o tipo.
    valor_centavos: int = Field(sa_type=BigInteger)
    motivo: str = Field(max_length=200)
    # Só na devolução: como o dinheiro voltou e o pedido cancelado.
    forma: FormaPagamento | None = None
    pedido_id: int | None = Field(default=None, foreign_key="pedidos.id")
    usuario_id: int = Field(foreign_key="usuarios.id")
    criado_em: datetime = Field(default_factory=agora, sa_column=coluna_de_data())


class Payment(SQLModel, table=True):
    """Uma parte do pagamento de um pedido. A que foi trocada numa correção fica aqui, com quem trocou e quando, e não conta mais."""

    __tablename__ = "pagamentos"

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    pedido_id: int = Field(foreign_key="pedidos.id", index=True)
    caixa_id: int = Field(foreign_key="caixas.id", index=True)
    forma: FormaPagamento
    valor_centavos: int = Field(sa_type=BigInteger)
    # O que o cliente entregou em dinheiro: o troco é o que passa do valor. Nulo quando não foi dito.
    recebido_centavos: int | None = Field(default=None, sa_type=BigInteger)
    usuario_id: int = Field(foreign_key="usuarios.id")
    criado_em: datetime = Field(default_factory=agora, sa_column=coluna_de_data())
    trocado_por: int | None = Field(default=None, foreign_key="usuarios.id")
    trocado_em: datetime | None = Field(default=None, sa_column=coluna_de_data(obrigatoria=False))
