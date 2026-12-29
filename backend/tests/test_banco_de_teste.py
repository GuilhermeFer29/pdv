"""A rodada de testes segura o banco de teste só para ela, e cada teste começa com as tabelas vazias."""
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from sqlmodel import SQLModel

from tests.ajudas import criar_acesso
from tests.conftest import BANCO, URL_POSTGRES

# As tabelas que cada volta do teste abaixo encontrou: o número interno muda quando uma tabela é recriada.
_ENCONTRADAS: list[dict[str, int]] = []


async def _tentar_trava(nome: str) -> bool:
    """Tenta, por outra conexão, a trava que uma rodada no banco `nome` pegaria. Solta em seguida."""
    outra = create_async_engine(URL_POSTGRES, isolation_level="AUTOCOMMIT")
    async with outra.connect() as conn:
        conseguiu = await conn.scalar(text("SELECT pg_try_advisory_lock(hashtext(:nome))"), {"nome": nome})
        if conseguiu:
            await conn.execute(text("SELECT pg_advisory_unlock(hashtext(:nome))"), {"nome": nome})
    await outra.dispose()
    return bool(conseguiu)


async def test_outra_rodada_no_mesmo_banco_espera_a_vez(client):
    assert await _tentar_trava(BANCO) is False


async def test_a_rodada_nao_abre_o_banco_de_quem_usa_o_sistema(client, engine):
    async with engine.connect() as conn:
        # A trava só existe no banco em que foi pedida: aqui se vê onde a rodada a segura.
        donos = await conn.scalars(text("SELECT DISTINCT datname FROM pg_locks JOIN pg_database ON pg_database.oid = database WHERE locktype = 'advisory' AND objid::bigint = hashtext(:nome)::bigint & 4294967295"), {"nome": BANCO})
        assert list(donos) == ["postgres"]


async def test_rodada_em_outro_banco_de_teste_nao_espera(client):
    assert await _tentar_trava(f"{BANCO}_de_outra_copia") is True


@pytest.mark.parametrize("volta", [1, 2, 3])
async def test_as_tabelas_sao_as_mesmas_na_rodada_inteira_e_cada_teste_comeca_vazio_e_do_numero_1(client, engine, volta):
    async with engine.connect() as conn:
        linhas = {tabela.name: await conn.scalar(text(f'SELECT count(*) FROM "{tabela.name}"')) for tabela in SQLModel.metadata.sorted_tables}
        tabelas = await conn.execute(text("SELECT relname, oid::bigint FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace"))
        _ENCONTRADAS.append({nome: numero for nome, numero in tabelas})

    # O que esta volta grava é o que a próxima não pode encontrar.
    acesso = await criar_acesso("Lanchonete A")

    assert set(linhas) == set(_ENCONTRADAS[-1]) and set(linhas.values()) == {0}
    assert (acesso.loja_id, acesso.usuario_id) == (1, 1)
    assert _ENCONTRADAS[-1] == _ENCONTRADAS[0]
