"""categoria diz se controla estoque"""
import sqlalchemy as sa
from alembic import op
from alembic.util import CommandError

revision = "6809bebb68da"
down_revision = "f74f59d042f8"


def upgrade() -> None:
    # As categorias que já existem continuam controlando, como era até aqui. Daqui em diante quem cadastra escolhe.
    op.add_column("categorias", sa.Column("controla_estoque", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.alter_column("categorias", "controla_estoque", server_default=None)


def downgrade() -> None:
    raise CommandError("As migrações só andam para a frente: voltar uma versão apagaria dados. Corrija com uma migração nova.")
