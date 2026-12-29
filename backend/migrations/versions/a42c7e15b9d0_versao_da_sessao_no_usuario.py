"""versão da sessão no usuário"""
import sqlalchemy as sa
from alembic import op
from alembic.util import CommandError

revision = "a42c7e15b9d0"
down_revision = "e6a30c7f12d8"


def upgrade() -> None:
    # Zero é o que vale para a sessão que não diz a versão: quem entrou antes daqui continua dentro.
    op.add_column("usuarios", sa.Column("versao_da_sessao", sa.Integer(), nullable=False, server_default="0"))
    op.alter_column("usuarios", "versao_da_sessao", server_default=None)


def downgrade() -> None:
    raise CommandError("As migrações só andam para a frente: voltar uma versão apagaria dados. Corrija com uma migração nova.")
