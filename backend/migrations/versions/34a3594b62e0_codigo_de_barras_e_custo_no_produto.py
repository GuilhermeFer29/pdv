"""código de barras e custo no produto"""
import sqlalchemy as sa
from alembic import op
from alembic.util import CommandError

revision = "34a3594b62e0"
down_revision = "6809bebb68da"


def upgrade() -> None:
    # Os produtos que já existem ficam sem código e sem custo, até o dono informar.
    op.add_column("produtos", sa.Column("codigo_de_barras", sa.String(length=14), nullable=True))
    op.add_column("produtos", sa.Column("custo_centavos", sa.Integer(), nullable=True))
    op.create_index("produtos_codigo_unico_na_loja", "produtos", ["loja_id", "codigo_de_barras"], unique=True, postgresql_where=sa.text("codigo_de_barras IS NOT NULL"))


def downgrade() -> None:
    raise CommandError("As migrações só andam para a frente: voltar uma versão apagaria dados. Corrija com uma migração nova.")
