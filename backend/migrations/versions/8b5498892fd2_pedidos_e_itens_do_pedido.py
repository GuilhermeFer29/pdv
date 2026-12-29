"""Pedidos e itens do pedido."""
import sqlalchemy as sa
from alembic import op
from alembic.util import CommandError

revision = "8b5498892fd2"
down_revision = "6809bebb68da"


def upgrade() -> None:
    op.create_table("pedidos",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("loja_id", sa.Integer(), sa.ForeignKey("lojas.id"), nullable=False, index=True),
        sa.Column("identificador", sa.Uuid(), nullable=False),
        sa.Column("resumo", sa.String(length=64), nullable=False),
        sa.Column("dia", sa.Date(), nullable=False),
        sa.Column("numero", sa.Integer(), nullable=False),
        sa.Column("tipo", sa.Enum("BALCAO", "RETIRADA", "ENTREGA", name="tipopedido"), nullable=False),
        sa.Column("nome", sa.String(length=120), nullable=False),
        sa.Column("mesa", sa.String(length=20), nullable=True),
        sa.Column("preparo", sa.Enum("NA_FILA", name="preparo"), nullable=False),
        sa.Column("pagamento", sa.Enum("A_RECEBER", name="pagamento"), nullable=False),
        sa.Column("total_centavos", sa.BigInteger(), nullable=False),
        sa.Column("usuario_id", sa.Integer(), sa.ForeignKey("usuarios.id"), nullable=False),
        sa.Column("criado_em", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("loja_id", "dia", "numero"),
        sa.UniqueConstraint("loja_id", "identificador"),
    )
    op.create_table("itens_do_pedido",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("loja_id", sa.Integer(), sa.ForeignKey("lojas.id"), nullable=False, index=True),
        sa.Column("pedido_id", sa.Integer(), sa.ForeignKey("pedidos.id"), nullable=False, index=True),
        sa.Column("produto_id", sa.Integer(), sa.ForeignKey("produtos.id"), nullable=False),
        sa.Column("nome", sa.String(length=120), nullable=False),
        sa.Column("preco_centavos", sa.Integer(), nullable=False),
        sa.Column("unidades", sa.Integer(), nullable=False),
        sa.Column("remocoes", sa.JSON(), nullable=False),
        sa.Column("observacao", sa.String(length=140), nullable=False),
    )


def downgrade() -> None:
    raise CommandError("As migrações só andam para a frente: voltar uma versão apagaria dados. Corrija com uma migração nova.")
