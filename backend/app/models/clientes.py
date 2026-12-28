"""Quem compra da loja e onde recebe."""
from sqlalchemy import UniqueConstraint
from sqlmodel import Field, SQLModel


class Customer(SQLModel, table=True):
    __tablename__ = "clientes"
    # O telefone não se repete na loja; duas lojas podem ter o mesmo.
    __table_args__ = (UniqueConstraint("loja_id", "telefone"),)

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    nome: str = Field(max_length=120)
    # Só DDD e número, em algarismos.
    telefone: str = Field(max_length=11)
    # O texto opcional que falta fica vazio.
    observacao: str = Field(max_length=300)


class Address(SQLModel, table=True):
    __tablename__ = "enderecos"

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    cliente_id: int = Field(foreign_key="clientes.id", index=True)
    logradouro: str = Field(max_length=120)
    # Texto, porque existe "s/n" e "120-A".
    numero: str = Field(max_length=10)
    bairro: str = Field(max_length=60)
    complemento: str = Field(max_length=60)
    referencia: str = Field(max_length=120)
