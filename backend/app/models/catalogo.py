"""O que a loja vende. Dinheiro em centavos inteiros e quantidade em milésimos inteiros."""
from enum import StrEnum

from sqlalchemy import JSON, Column, Index, text
from sqlmodel import Field, SQLModel


class Unidade(StrEnum):
    UN = "un"
    KG = "kg"
    G = "g"
    L = "l"
    ML = "ml"


class Category(SQLModel, table=True):
    __tablename__ = "categorias"
    # O nome não se repete na loja, nem trocando maiúsculas por minúsculas.
    __table_args__ = (Index("categorias_nome_unico_na_loja", "loja_id", text("lower(nome)"), unique=True),)

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    nome: str = Field(max_length=60)
    # Posição na lista: a menor aparece primeiro.
    ordem: int = Field(ge=0)


class Product(SQLModel, table=True):
    __tablename__ = "produtos"

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    categoria_id: int | None = Field(default=None, foreign_key="categorias.id")
    nome: str = Field(max_length=120)
    preco_centavos: int = Field(ge=0)
    unidade: Unidade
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
