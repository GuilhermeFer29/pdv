"""Fixtures: banco de teste isolado no PostgreSQL local e cliente HTTP da API."""
import os
import re


def conferir_banco_de_teste(nome: str) -> str:
    """Os testes apagam as tabelas: só rodam num banco que seja de teste pelo nome."""
    if not re.fullmatch(r"pdv_teste\w*", nome):
        raise RuntimeError(f"PDV_TEST_DB={nome!r} não é um banco de teste: o nome precisa começar com pdv_teste")
    return nome


# Cada cópia do código pode ter o seu banco de teste: a prova da fábrica roda o código antigo em outro.
BANCO = conferir_banco_de_teste(os.environ.get("PDV_TEST_DB", "pdv_teste"))
# Sempre o banco de teste local, mesmo que exista um DATABASE_URL exportado.
os.environ["DATABASE_URL"] = f"postgresql+asyncpg://pdv:pdv-local@127.0.0.1:55433/{BANCO}"
# Um segredo só dos testes, para nenhum teste depender do segredo de verdade.
os.environ["JWT_SECRET"] = "segredo-usado-apenas-nos-testes-automaticos"

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, create_async_engine
from sqlmodel import SQLModel

from app import database as app_database
from app.config import get_settings
from app.main import app
from tests.ajudas import Acesso, criar_acesso

URL = get_settings().database_url


@pytest_asyncio.fixture(scope="session", autouse=True)
async def criar_banco():
    admin = create_async_engine(URL.rsplit("/", 1)[0] + "/pdv", isolation_level="AUTOCOMMIT")
    async with admin.connect() as conn:
        # Uma rodada por vez em cada banco de teste: duas ao mesmo tempo apagariam as tabelas uma da outra.
        # A trava vive nesta conexão: a segunda rodada espera aqui, e se a primeira cair a trava solta sozinha.
        await conn.execute(text("SELECT pg_advisory_lock(hashtext(:nome))"), {"nome": BANCO})
        exists = await conn.scalar(text("SELECT 1 FROM pg_database WHERE datname = :nome"), {"nome": BANCO})
        if not exists:
            await conn.execute(text(f'CREATE DATABASE "{BANCO}"'))
        tabelas = _abrir_banco()
        async with tabelas.begin() as preparo:
            # A rodada começa do zero, mesmo que outra cópia do código tenha deixado tabelas diferentes neste banco de teste.
            await preparo.execute(text("DROP SCHEMA public CASCADE"))
            await preparo.execute(text("CREATE SCHEMA public"))
            await preparo.run_sync(SQLModel.metadata.create_all)
        await tabelas.dispose()
        yield
    await admin.dispose()


def _abrir_banco() -> AsyncEngine:
    # Sem esperar o disco a cada gravação: só mudaria algo se o banco de teste precisasse sobreviver a uma queda de energia.
    return create_async_engine(URL, connect_args={"server_settings": {"synchronous_commit": "off"}})


async def _esvaziar(conn: AsyncConnection) -> None:
    """Tira todas as linhas e volta os números para o 1. Recriar as tabelas a cada teste tomava quase todo o tempo da rodada."""
    for tabela in reversed(SQLModel.metadata.sorted_tables):
        await conn.execute(tabela.delete())
    await conn.execute(text("SELECT setval(format('%I.%I', schemaname, sequencename)::regclass, 1, false) FROM pg_sequences WHERE schemaname = 'public'"))


@pytest_asyncio.fixture
async def engine(criar_banco):
    test_engine = _abrir_banco()
    async with test_engine.begin() as conn:
        await _esvaziar(conn)
    # A fábrica de sessão real do sistema passa a usar o banco de teste.
    app_database.async_session_maker.configure(bind=test_engine)
    yield test_engine
    await test_engine.dispose()


@pytest_asyncio.fixture
async def client(engine):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://teste") as http:
        yield http


@pytest_asyncio.fixture
async def dono(client) -> Acesso:
    return await criar_acesso("Lanchonete A")


@pytest_asyncio.fixture
async def outra_loja(client) -> Acesso:
    return await criar_acesso("Mercearia B")
