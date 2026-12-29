"""O custo do produto no item do pedido."""
import sqlalchemy as sa
from alembic import op
from alembic.util import CommandError

revision = "e6a30c7f12d8"
down_revision = "e63a9f12cd58"


def upgrade() -> None:
    # Os itens que já existem ficam sem custo: o de hoje pode não ser o do dia da venda.
    op.add_column("itens_do_pedido", sa.Column("custo_centavos", sa.Integer(), nullable=True))


def downgrade() -> None:
    raise CommandError("As migrações só andam para a frente: voltar uma versão apagaria dados. Corrija com uma migração nova.")
