"""Os pedidos e o que foi vendido em cada um. O item guarda o nome, o preço e o custo como estavam: mudar o cadastro depois não altera pedido antigo."""
from datetime import date, datetime
from enum import StrEnum
from uuid import UUID

from sqlalchemy import JSON, BigInteger, Column, Index, UniqueConstraint
from sqlmodel import Field, SQLModel

from app.models.base import agora, coluna_de_data


class TipoPedido(StrEnum):
    BALCAO = "balcao"
    RETIRADA = "retirada"
    ENTREGA = "entrega"


# O preparo e o pagamento são duas situações separadas: a entrega sai antes de ser paga, e o pedido cancelado continua dizendo se tinha sido pago.
class Preparo(StrEnum):
    NA_FILA = "na_fila"
    PRONTO = "pronto"
    ENTREGUE = "entregue"
    CANCELADO = "cancelado"


class Pagamento(StrEnum):
    A_RECEBER = "a_receber"
    PAGO = "pago"


class Order(SQLModel, table=True):
    __tablename__ = "pedidos"
    # A última garantia: nem o número do dia nem o identificador do aparelho se repetem na loja. Duas lojas podem ter os mesmos.
    # O índice é da fila, consultada a cada 3 segundos: sem ele, cada consulta leria todos os pedidos que a loja já teve.
    __table_args__ = (UniqueConstraint("loja_id", "dia", "numero"), UniqueConstraint("loja_id", "identificador"), Index("pedidos_por_preparo", "loja_id", "preparo"))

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
    # De quem pediu: o que o atendente escreveu ou, sem isso, o do cadastro. Vazio quando ninguém disse.
    nome: str = Field(max_length=120)
    # O cliente do cadastro, quando há. O telefone é uma cópia, como o nome.
    cliente_id: int | None = Field(default=None, foreign_key="clientes.id", index=True)
    telefone: str | None = Field(default=None, max_length=11)
    # Só na entrega: onde o cliente pediu desta vez, que pode não estar no cadastro.
    endereco: dict[str, str] | None = Field(default=None, sa_column=Column(JSON(none_as_null=True)))
    # Escrita pelo atendente em cada entrega. O total já conta com ela.
    taxa_de_entrega_centavos: int = Field(default=0, ge=0)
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
    # De uma unidade. Só o relatório o usa: nenhuma resposta de pedido o mostra, nem ao dono. Nulo quando o cadastro não dizia, e nos itens de antes de ele existir.
    custo_centavos: int | None = Field(default=None, ge=0)
    # Unidades inteiras vendidas, e não os milésimos do estoque.
    unidades: int = Field(ge=1)
    # As observações prontas escolhidas, como "sem cebola", e a que foi escrita à mão.
    remocoes: list[str] = Field(sa_column=Column(JSON, nullable=False))
    # O nome e o preço de cada um. Sem o número do adicional, que muda a cada edição do produto.
    adicionais: list[dict[str, str | int]] = Field(sa_column=Column(JSON, nullable=False))
    observacao: str = Field(max_length=140)


class OrderStep(SQLModel, table=True):
    """Cada vez que o preparo de um pedido mudou, também quando voltou atrás. Uma linha nunca é alterada nem apagada."""

    __tablename__ = "passos_do_pedido"

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    pedido_id: int = Field(foreign_key="pedidos.id", index=True)
    # A situação em que o pedido ficou.
    preparo: Preparo
    usuario_id: int = Field(foreign_key="usuarios.id")
    criado_em: datetime = Field(default_factory=agora, sa_column=coluna_de_data())
    # Só no cancelamento: o motivo, se o lanche já estava feito e, quando a senha dele foi precisa, o dono que autorizou.
    motivo: str | None = Field(default=None, max_length=200)
    lanche_feito: bool | None = None
    autorizado_por: int | None = Field(default=None, foreign_key="usuarios.id")
