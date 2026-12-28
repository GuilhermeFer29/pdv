"""Liga o Alembic ao banco e aos modelos. Uso, dentro de backend/: uv run alembic upgrade head"""
import asyncio
import logging

from alembic import context
from sqlalchemy import Connection
from sqlalchemy.ext.asyncio import create_async_engine
from sqlmodel import SQLModel

import app.models  # noqa: F401  Registra todas as tabelas no SQLModel.metadata.
from app.config import DatabaseSettings


def migrar(conexao: Connection) -> None:
    context.configure(connection=conexao, target_metadata=SQLModel.metadata, compare_server_default=True)
    with context.begin_transaction():
        context.run_migrations()


async def conectar_e_migrar() -> None:
    engine = create_async_engine(DatabaseSettings().database_url)
    async with engine.connect() as conexao:
        await conexao.run_sync(migrar)
    await engine.dispose()


# Mostra no terminal cada migração aplicada.
logging.basicConfig(format="%(message)s")
logging.getLogger("alembic").setLevel(logging.INFO)
asyncio.run(conectar_e_migrar())
