"""Tabelas iniciais: lojas, acesso, produtos, estoque e clientes."""
import sqlalchemy as sa
from alembic import op
from alembic.util import CommandError

revision = "f74f59d042f8"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table("entradas_recusadas",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("email_resumo", sa.String(length=64), nullable=False, index=True),
        sa.Column("criado_em", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table("lojas",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("nome", sa.String(length=120), nullable=False),
        sa.Column("minutos_atraso", sa.Integer(), nullable=False),
        sa.Column("criado_em", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table("categorias",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("loja_id", sa.Integer(), sa.ForeignKey("lojas.id"), nullable=False, index=True),
        sa.Column("nome", sa.String(length=60), nullable=False),
        sa.Column("ordem", sa.Integer(), nullable=False),
    )
    op.create_index("categorias_nome_unico_na_loja", "categorias", ["loja_id", sa.literal_column("lower(nome)")], unique=True)
    op.create_table("clientes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("loja_id", sa.Integer(), sa.ForeignKey("lojas.id"), nullable=False, index=True),
        sa.Column("nome", sa.String(length=120), nullable=False),
        sa.Column("telefone", sa.String(length=11), nullable=False),
        sa.Column("observacao", sa.String(length=300), nullable=False),
        sa.UniqueConstraint("loja_id", "telefone"),
    )
    op.create_table("usuarios",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("loja_id", sa.Integer(), sa.ForeignKey("lojas.id"), nullable=False, index=True),
        sa.Column("nome", sa.String(length=120), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=False, index=True, unique=True),
        sa.Column("senha_hash", sa.String(), nullable=False),
        sa.Column("perfil", sa.Enum("DONO", "ATENDENTE", "COZINHA", name="perfil"), nullable=False),
        sa.Column("ativo", sa.Boolean(), nullable=False),
    )
    op.create_table("enderecos",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("loja_id", sa.Integer(), sa.ForeignKey("lojas.id"), nullable=False, index=True),
        sa.Column("cliente_id", sa.Integer(), sa.ForeignKey("clientes.id"), nullable=False, index=True),
        sa.Column("logradouro", sa.String(length=120), nullable=False),
        sa.Column("numero", sa.String(length=10), nullable=False),
        sa.Column("bairro", sa.String(length=60), nullable=False),
        sa.Column("complemento", sa.String(length=60), nullable=False),
        sa.Column("referencia", sa.String(length=120), nullable=False),
    )
    op.create_table("produtos",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("loja_id", sa.Integer(), sa.ForeignKey("lojas.id"), nullable=False, index=True),
        sa.Column("categoria_id", sa.Integer(), sa.ForeignKey("categorias.id"), nullable=True),
        sa.Column("nome", sa.String(length=120), nullable=False),
        sa.Column("preco_centavos", sa.Integer(), nullable=False),
        sa.Column("unidade", sa.Enum("UN", "KG", "G", "L", "ML", name="unidade"), nullable=False),
        sa.Column("tipo", sa.Enum("UNIDADE", "COMPOSTO", name="tipoproduto"), nullable=False),
        sa.Column("estoque_minimo", sa.Integer(), nullable=False),
        sa.Column("vendavel", sa.Boolean(), nullable=False),
        sa.Column("ativo", sa.Boolean(), nullable=False),
        sa.Column("remocoes", sa.JSON(), nullable=False),
        sa.Column("ncm", sa.String(length=8), nullable=True),
        sa.Column("cest", sa.String(length=7), nullable=True),
        sa.Column("origem", sa.String(length=1), nullable=True),
        sa.Column("csosn", sa.String(length=4), nullable=True),
        sa.Column("cclasstrib", sa.String(length=6), nullable=True),
    )
    op.create_table("adicionais",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("loja_id", sa.Integer(), sa.ForeignKey("lojas.id"), nullable=False, index=True),
        sa.Column("produto_id", sa.Integer(), sa.ForeignKey("produtos.id"), nullable=False, index=True),
        sa.Column("nome", sa.String(length=60), nullable=False),
        sa.Column("preco_centavos", sa.Integer(), nullable=False),
        sa.Column("ingrediente_id", sa.Integer(), sa.ForeignKey("produtos.id"), nullable=True, index=True),
        sa.Column("quantidade", sa.Integer(), nullable=True),
    )
    op.create_table("itens_de_receita",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("loja_id", sa.Integer(), sa.ForeignKey("lojas.id"), nullable=False, index=True),
        sa.Column("produto_id", sa.Integer(), sa.ForeignKey("produtos.id"), nullable=False),
        sa.Column("ingrediente_id", sa.Integer(), sa.ForeignKey("produtos.id"), nullable=False, index=True),
        sa.Column("quantidade", sa.Integer(), nullable=False),
        sa.UniqueConstraint("produto_id", "ingrediente_id"),
    )
    op.create_table("movimentos_de_estoque",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("loja_id", sa.Integer(), sa.ForeignKey("lojas.id"), nullable=False, index=True),
        sa.Column("produto_id", sa.Integer(), sa.ForeignKey("produtos.id"), nullable=False, index=True),
        sa.Column("tipo", sa.Enum("ENTRADA", "PERDA", "CONTAGEM", "VENDA", "CANCELAMENTO", name="tipomovimento"), nullable=False),
        sa.Column("quantidade", sa.BigInteger(), nullable=False),
        sa.Column("motivo", sa.String(length=200), nullable=False),
        sa.Column("usuario_id", sa.Integer(), sa.ForeignKey("usuarios.id"), nullable=False),
        sa.Column("criado_em", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    raise CommandError("As migrações só andam para a frente: voltar uma versão apagaria dados. Corrija com uma migração nova.")
