"""Pedido com adicionais, cliente e entrega, e o pedido na linha do estoque."""
import sqlalchemy as sa
from alembic import op
from alembic.util import CommandError

revision = "c41d7e0a95b3"
down_revision = "34a3594b62e0"


def upgrade() -> None:
    op.add_column("pedidos", sa.Column("cliente_id", sa.Integer(), sa.ForeignKey("clientes.id"), nullable=True, index=True))
    op.add_column("pedidos", sa.Column("telefone", sa.String(length=11), nullable=True))
    op.add_column("pedidos", sa.Column("endereco", sa.JSON(), nullable=True))
    # Os itens que já existem foram vendidos sem adicional. Daqui em diante quem grava diz.
    op.add_column("itens_do_pedido", sa.Column("adicionais", sa.JSON(), nullable=False, server_default="[]"))
    op.alter_column("itens_do_pedido", "adicionais", server_default=None)
    op.add_column("movimentos_de_estoque", sa.Column("pedido_id", sa.Integer(), sa.ForeignKey("pedidos.id"), nullable=True, index=True))


def downgrade() -> None:
    raise CommandError("As migrações só andam para a frente: voltar uma versão apagaria dados. Corrija com uma migração nova.")
