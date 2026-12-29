"""Caixa, movimentos de caixa e pagamentos."""
import sqlalchemy as sa
from alembic import op
from alembic.util import CommandError

revision = "c41e7d90ab36"
down_revision = "c41d7e0a95b3"


def upgrade() -> None:
    # Só acrescenta a situação: os pedidos já gravados continuam a receber.
    op.execute("ALTER TYPE pagamento ADD VALUE 'PAGO'")
    op.create_table("caixas",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("loja_id", sa.Integer(), sa.ForeignKey("lojas.id"), nullable=False, index=True),
        sa.Column("fundo_centavos", sa.BigInteger(), nullable=False),
        sa.Column("aberto_por", sa.Integer(), sa.ForeignKey("usuarios.id"), nullable=False),
        sa.Column("aberto_em", sa.DateTime(timezone=True), nullable=False),
        sa.Column("fechado_por", sa.Integer(), sa.ForeignKey("usuarios.id"), nullable=True),
        sa.Column("fechado_em", sa.DateTime(timezone=True), nullable=True),
        *[sa.Column(f"{nome}_centavos", sa.BigInteger(), nullable=True) for nome in ("contado", "esperado", "diferenca", "dinheiro", "pix", "debito", "credito", "sangrias", "suprimentos")],
        sa.Column("pedidos_a_receber", sa.Integer(), nullable=True),
    )
    op.create_index("caixas_um_aberto_por_loja", "caixas", ["loja_id"], unique=True, postgresql_where=sa.text("fechado_em IS NULL"))
    op.create_table("movimentos_de_caixa",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("loja_id", sa.Integer(), sa.ForeignKey("lojas.id"), nullable=False, index=True),
        sa.Column("caixa_id", sa.Integer(), sa.ForeignKey("caixas.id"), nullable=False, index=True),
        sa.Column("identificador", sa.Uuid(), nullable=False),
        sa.Column("tipo", sa.Enum("SANGRIA", "SUPRIMENTO", name="tipomovimentocaixa"), nullable=False),
        sa.Column("valor_centavos", sa.BigInteger(), nullable=False),
        sa.Column("motivo", sa.String(length=200), nullable=False),
        sa.Column("usuario_id", sa.Integer(), sa.ForeignKey("usuarios.id"), nullable=False),
        sa.Column("criado_em", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("loja_id", "identificador"),
    )
    op.create_table("pagamentos",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("loja_id", sa.Integer(), sa.ForeignKey("lojas.id"), nullable=False, index=True),
        sa.Column("pedido_id", sa.Integer(), sa.ForeignKey("pedidos.id"), nullable=False, index=True),
        sa.Column("caixa_id", sa.Integer(), sa.ForeignKey("caixas.id"), nullable=False, index=True),
        sa.Column("forma", sa.Enum("DINHEIRO", "PIX", "DEBITO", "CREDITO", name="formapagamento"), nullable=False),
        sa.Column("valor_centavos", sa.BigInteger(), nullable=False),
        sa.Column("recebido_centavos", sa.BigInteger(), nullable=True),
        sa.Column("usuario_id", sa.Integer(), sa.ForeignKey("usuarios.id"), nullable=False),
        sa.Column("criado_em", sa.DateTime(timezone=True), nullable=False),
        sa.Column("trocado_por", sa.Integer(), sa.ForeignKey("usuarios.id"), nullable=True),
        sa.Column("trocado_em", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    raise CommandError("As migrações só andam para a frente: voltar uma versão apagaria dados. Corrija com uma migração nova.")
