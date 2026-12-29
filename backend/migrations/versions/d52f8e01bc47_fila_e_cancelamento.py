"""Andamento e cancelamento do pedido, e a devolução no caixa."""
import sqlalchemy as sa
from alembic import op
from alembic.util import CommandError
from sqlalchemy.dialects import postgresql

revision = "d52f8e01bc47"
down_revision = "c41e7d90ab36"


def upgrade() -> None:
    # Nenhum destes valores aparece mais abaixo: o PostgreSQL só deixa usar um valor novo depois de confirmada a transação em que ele nasceu.
    for lista, valor in (("preparo", "PRONTO"), ("preparo", "ENTREGUE"), ("preparo", "CANCELADO"), ("tipomovimentocaixa", "DEVOLUCAO")):
        op.execute(f"ALTER TYPE {lista} ADD VALUE '{valor}'")
    op.create_index("pedidos_por_preparo", "pedidos", ["loja_id", "preparo"])
    op.create_table("passos_do_pedido",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("loja_id", sa.Integer(), sa.ForeignKey("lojas.id"), nullable=False, index=True),
        sa.Column("pedido_id", sa.Integer(), sa.ForeignKey("pedidos.id"), nullable=False, index=True),
        sa.Column("preparo", postgresql.ENUM(name="preparo", create_type=False), nullable=False),
        sa.Column("usuario_id", sa.Integer(), sa.ForeignKey("usuarios.id"), nullable=False),
        sa.Column("criado_em", sa.DateTime(timezone=True), nullable=False),
        sa.Column("motivo", sa.String(length=200), nullable=True),
        sa.Column("lanche_feito", sa.Boolean(), nullable=True),
        sa.Column("autorizado_por", sa.Integer(), sa.ForeignKey("usuarios.id"), nullable=True),
    )
    op.add_column("movimentos_de_caixa", sa.Column("forma", postgresql.ENUM(name="formapagamento", create_type=False), nullable=True))
    op.add_column("movimentos_de_caixa", sa.Column("pedido_id", sa.Integer(), sa.ForeignKey("pedidos.id"), nullable=True))
    # Nos caixas que já existem nada foi devolvido. Daqui em diante quem grava diz.
    for forma in ("dinheiro", "pix", "debito", "credito"):
        op.add_column("caixas", sa.Column(f"devolvido_{forma}_centavos", sa.BigInteger(), nullable=False, server_default="0"))
        op.alter_column("caixas", f"devolvido_{forma}_centavos", server_default=None)


def downgrade() -> None:
    raise CommandError("As migrações só andam para a frente: voltar uma versão apagaria dados. Corrija com uma migração nova.")
