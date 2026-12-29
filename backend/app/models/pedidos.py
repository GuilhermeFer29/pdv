"""Os pedidos e o que foi vendido em cada um. O item guarda o nome e o preço como estavam: mudar o cadastro depois não altera pedido antigo."""
from datetime import date, datetime
from enum import StrEnum
from uuid import UUID

from sqlalchemy import JSON, BigInteger, Column, UniqueConstraint
from sqlmodel import Field, SQLModel

from app.models.base import agora, coluna_de_data


class TipoPedido(StrEnum):
    BALCAO = "balcao"
    RETIRADA = "retirada"
    # Ainda recusada: precisa de cliente e endereço.
    ENTREGA = "entrega"


# O preparo e o pagamento são duas situações separadas. Aqui o pedido só nasce; as que vêm depois entram com os seus pedidos.
class Preparo(StrEnum):
    NA_FILA = "na_fila"


class Pagamento(StrEnum):
    A_RECEBER = "a_receber"
    PAGO = "pago"


class Order(SQLModel, table=True):
    __tablename__ = "pedidos"
    # A última garantia: nem o número do dia nem o identificador do aparelho se repetem na loja. Duas lojas podem ter os mesmos.
    __table_args__ = (UniqueConstraint("loja_id", "dia", "numero"), UniqueConstraint("loja_id", "identificador"))

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    # Criado no aparelho que enviou, para o reenvio não duplicar o pedido.
    identificador: UUID
    # Do conteúdo enviado: diz se o reenvio é mesmo o mesmo pedido.
    resumo: str = Field(max_length=64)
    # O dia de Brasília, e a posição do pedido nele.
    dia: date
    numero: int = Field(ge=1)
    tipo: TipoPedido
    # De quem pediu. Vazio quando ninguém disse.
    nome: str = Field(max_length=120)
    # Só no balcão. Nula quando o pedido não é de mesa nenhuma.
    mesa: str | None = Field(default=None, max_length=20)
    preparo: Preparo = Field(default=Preparo.NA_FILA)
    pagamento: Pagamento = Field(default=Pagamento.A_RECEBER)
    # Coluna das grandes: cinquenta itens no maior preço passam do que cabe na comum.
    total_centavos: int = Field(sa_type=BigInteger)
    # Quem registrou: vem da sessão, nunca do que foi enviado.
    usuario_id: int = Field(foreign_key="usuarios.id")
    criado_em: datetime = Field(default_factory=agora, sa_column=coluna_de_data())


class OrderItem(SQLModel, table=True):
    __tablename__ = "itens_do_pedido"

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    pedido_id: int = Field(foreign_key="pedidos.id", index=True)
    produto_id: int = Field(foreign_key="produtos.id")
    nome: str = Field(max_length=120)
    preco_centavos: int = Field(ge=0)
    # Unidades inteiras vendidas, e não os milésimos do estoque.
    unidades: int = Field(ge=1)
    # As observações prontas escolhidas, como "sem cebola", e a que foi escrita à mão.
    remocoes: list[str] = Field(sa_column=Column(JSON, nullable=False))
    observacao: str = Field(max_length=140)
