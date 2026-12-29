"""Lojas, as pessoas que entram no sistema e as entradas recusadas."""
from datetime import datetime
from enum import StrEnum

from sqlmodel import Field, SQLModel

from app.models.base import agora, coluna_de_data


class Perfil(StrEnum):
    DONO = "dono"
    ATENDENTE = "atendente"
    COZINHA = "cozinha"


class Store(SQLModel, table=True):
    __tablename__ = "lojas"

    id: int | None = Field(default=None, primary_key=True)
    nome: str = Field(max_length=120)
    # Minutos até um pedido contar como atrasado.
    minutos_atraso: int = Field(default=15, ge=1, le=240)
    criado_em: datetime = Field(default_factory=agora, sa_column=coluna_de_data())


class User(SQLModel, table=True):
    __tablename__ = "usuarios"

    id: int | None = Field(default=None, primary_key=True)
    loja_id: int = Field(foreign_key="lojas.id", index=True)
    nome: str = Field(max_length=120)
    # Sempre em minúsculas: é com ele que a pessoa entra.
    email: str = Field(max_length=254, unique=True, index=True)
    senha_hash: str
    perfil: Perfil = Field(default=Perfil.ATENDENTE)
    ativo: bool = Field(default=True)
    # Vai escrita na sessão, que só vale enquanto for a mesma daqui. Sobe quando a senha troca e quando o acesso é desativado ou reativado.
    versao_da_sessao: int = Field(default=0)


class RefusedLogin(SQLModel, table=True):
    """Uma senha errada. Sem `loja_id`: quem não entrou não é de loja nenhuma, e o e-mail pode nem ter cadastro."""

    __tablename__ = "entradas_recusadas"

    id: int | None = Field(default=None, primary_key=True)
    # Nunca o que foi digitado: às vezes a pessoa escreve a senha no campo do e-mail.
    email_resumo: str = Field(max_length=64, index=True)
    criado_em: datetime = Field(default_factory=agora, sa_column=coluna_de_data())
