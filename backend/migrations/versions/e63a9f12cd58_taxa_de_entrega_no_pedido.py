"""taxa de entrega no pedido"""
import sqlalchemy as sa
from alembic import op
from alembic.util import CommandError

revision = "e63a9f12cd58"
down_revision = "d52f8e01bc47"


def upgrade() -> None:
    # Os pedidos que já existem foram cobrados sem taxa. Daqui em diante quem grava diz.
    op.add_column("pedidos", sa.Column("taxa_de_entrega_centavos", sa.Integer(), nullable=False, server_default="0"))
    op.alter_column("pedidos", "taxa_de_entrega_centavos", server_default=None)


def downgrade() -> None:
    raise CommandError("As migrações só andam para a frente: voltar uma versão apagaria dados. Corrija com uma migração nova.")
