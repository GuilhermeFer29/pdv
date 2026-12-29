"""O que a loja vende. Dinheiro em centavos inteiros e quantidade em milésimos inteiros."""
from enum import StrEnum

from sqlalchemy import JSON, Column, Index, UniqueConstraint, text
from sqlmodel import Field, SQLModel


class Unidade(StrEnum):
    UN = "un"
    KG = "kg"
    G = "g"
    L = "l"
    ML = "ml"


class TipoProduto(StrEnum):
    UNIDADE = "unidade"
    # Como o x-bacon: não tem prateleira própria, gasta os ingredientes da receita.
    COMPOSTO = "composto"


class Category(SQLModel, table=True):
    __tablename__ = "categorias"
    # O nome não se repete na loja, nem trocando maiúsculas por minúsculas.
    __table_args__ = (Index("categorias_nome_unico_na_loja", "loja_id", text("lower(nome)"), unique=True),)

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    nome: str = Field(max_length=60)
    # Posição na lista: a menor aparece primeiro.
    ordem: int = Field(ge=0)
    # Desligado, como nos lanches, os produtos da categoria vendem sem limite e saem do estoque. O livro de movimentos fica como está.
    controla_estoque: bool


class Product(SQLModel, table=True):
    __tablename__ = "produtos"
    # O código não se repete na loja; duas lojas podem ter o mesmo. O índice deixa de fora quem não tem código também para que trocar
    # um código não espere pelas gravações que só apontam para o produto: com um índice completo, o PostgreSQL usa uma trava mais forte.
    __table_args__ = (Index("produtos_codigo_unico_na_loja", "loja_id", "codigo_de_barras", unique=True, postgresql_where=text("codigo_de_barras IS NOT NULL")),)

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    categoria_id: int | None = Field(default=None, foreign_key="categorias.id")
    nome: str = Field(max_length=120)
    # Texto, porque os zeros à esquerda contam.
    codigo_de_barras: str | None = Field(default=None, max_length=14)
    preco_centavos: int = Field(ge=0)
    # Quanto a loja paga. Só o dono vê. Vazio quando ele não informou, que é diferente de custar zero.
    custo_centavos: int | None = Field(default=None, ge=0)
    unidade: Unidade
    tipo: TipoProduto
    # Em milésimos da unidade.
    estoque_minimo: int = Field(ge=0)
    # Um ingrediente, como o pão, tem estoque mas não aparece na venda.
    vendavel: bool
    # Produto não é apagado: sai de cena ficando inativo.
    ativo: bool
    # Botões prontos de observação, como "sem cebola".
    remocoes: list[str] = Field(sa_column=Column(JSON, nullable=False))
    # Campos fiscais, ainda opcionais: passam a ser exigidos quando a nota fiscal entrar.
    ncm: str | None = Field(default=None, max_length=8)
    cest: str | None = Field(default=None, max_length=7)
    origem: str | None = Field(default=None, max_length=1)
    csosn: str | None = Field(default=None, max_length=4)
    # Classificação dos impostos novos.
    cclasstrib: str | None = Field(default=None, max_length=6)


class RecipeItem(SQLModel, table=True):
    __tablename__ = "itens_de_receita"
    # O mesmo ingrediente não aparece duas vezes na receita.
    __table_args__ = (UniqueConstraint("produto_id", "ingrediente_id"),)

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    produto_id: int = Field(foreign_key="produtos.id")
    ingrediente_id: int = Field(foreign_key="produtos.id", index=True)
    # Em milésimos da unidade do ingrediente.
    quantidade: int = Field(gt=0)


class Addon(SQLModel, table=True):
    __tablename__ = "adicionais"

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    produto_id: int = Field(foreign_key="produtos.id", index=True)
    nome: str = Field(max_length=60)
    preco_centavos: int = Field(ge=0)
    # Só o adicional que gasta estoque tem ingrediente e quantidade, em milésimos da unidade do ingrediente.
    ingrediente_id: int | None = Field(default=None, foreign_key="produtos.id", index=True)
    quantidade: int | None = Field(default=None, gt=0)
