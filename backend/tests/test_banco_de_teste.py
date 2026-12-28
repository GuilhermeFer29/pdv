"""A rodada de testes segura o banco de teste só para ela."""
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from tests.conftest import BANCO, URL


async def _tentar_trava(nome: str) -> bool:
    """Tenta, por outra conexão, a trava que uma rodada no banco `nome` pegaria. Solta em seguida."""
    outra = create_async_engine(URL.rsplit("/", 1)[0] + "/pdv", isolation_level="AUTOCOMMIT")
    async with outra.connect() as conn:
        conseguiu = await conn.scalar(text("SELECT pg_try_advisory_lock(hashtext(:nome))"), {"nome": nome})
        if conseguiu:
            await conn.execute(text("SELECT pg_advisory_unlock(hashtext(:nome))"), {"nome": nome})
    await outra.dispose()
    return bool(conseguiu)


async def test_outra_rodada_no_mesmo_banco_espera_a_vez(client):
    assert await _tentar_trava(BANCO) is False


async def test_rodada_em_outro_banco_de_teste_nao_espera(client):
    assert await _tentar_trava(f"{BANCO}_de_outra_copia") is True
