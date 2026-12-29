"""O banco criado só pelas migrações é igual ao que os modelos pedem, e as migrações só andam para a frente."""
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
import pytest_asyncio
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from alembic.util import CommandError
from sqlalchemy import BigInteger, Column, ForeignKeyConstraint, Index, Integer, MetaData, String, Table, UniqueConstraint, text
from sqlalchemy.ext.asyncio import create_async_engine
from sqlmodel import SQLModel

from tests.conftest import BANCO, URL, conferir_banco_de_teste

BACKEND = Path(__file__).parents[1]
# Um segundo banco de teste, que só este arquivo cria e apaga: no outro as tabelas já nascem dos modelos.
BANCO_MIGRADO = conferir_banco_de_teste(f"{BANCO}_so_migracoes")
URL_MIGRADO = URL.rsplit("/", 1)[0] + f"/{BANCO_MIGRADO}"
RECUSA = "As migrações só andam para a frente"

# Tudo o que o PostgreSQL guarda das tabelas. O comparador do Alembic não vê os rótulos de um ENUM, a chave primária nem os CHECKs.
CATALOGO = text("""
    SELECT 'coluna', attrelid::regclass::text AS tabela, attname::text, concat_ws(' ', format_type(atttypid, atttypmod), CASE WHEN attnotnull THEN 'NOT NULL' END, pg_get_expr(adbin, adrelid))
    FROM pg_attribute JOIN pg_class ON pg_class.oid = attrelid LEFT JOIN pg_attrdef ON adrelid = attrelid AND adnum = attnum
    WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace AND attnum > 0 AND NOT attisdropped
    UNION ALL SELECT 'regra', conrelid::regclass::text, conname::text, pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace = 'public'::regnamespace
    UNION ALL SELECT 'índice', tablename::text, indexname::text, indexdef FROM pg_indexes WHERE schemaname = 'public'
    UNION ALL SELECT 'rótulo', enumtypid::regtype::text, enumlabel::text, '' FROM pg_enum
""")


def _alembic(*comando: str) -> subprocess.CompletedProcess[str]:
    """O comando que se digita em `backend/`, só com o endereço do banco: sem o segredo das sessões."""
    ambiente = {nome: valor for nome, valor in os.environ.items() if nome != "JWT_SECRET"} | {"DATABASE_URL": URL_MIGRADO}
    return subprocess.run([sys.executable, "-m", "alembic", *comando], cwd=BACKEND, env=ambiente, capture_output=True, text=True)


async def _catalogo(conn) -> set[tuple[str, str, str, str]]:
    return {tuple(linha) for linha in await conn.execute(CATALOGO) if linha.tabela != "alembic_version"}


async def _diferencas(migrado, modelos: MetaData) -> set[tuple[str, str, str, str]]:
    """O que existe só no banco das migrações ou só nos modelos. Vazio quando os dois são iguais."""
    async with migrado.connect() as conn:
        das_migracoes = await _catalogo(conn)
        # Os modelos criam as tabelas deles no mesmo lugar. Nada é gravado: a conexão fecha sem confirmar.
        await conn.execute(text("DROP SCHEMA public CASCADE"))
        await conn.execute(text("CREATE SCHEMA public"))
        await conn.run_sync(modelos.create_all)
        return das_migracoes ^ await _catalogo(conn)


async def _numeros_das_tabelas(migrado) -> dict[str, int]:
    """O número interno de cada tabela: muda quando ela é recriada."""
    async with migrado.connect() as conn:
        tabelas = await conn.execute(text("SELECT relname, oid::bigint FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace"))
        return {nome: numero for nome, numero in tabelas}


# O que já estava no banco quando a venda ganhou adicionais, cliente e entrega.
ANTES_DA_VENDA = (
    "INSERT INTO lojas (id, nome, minutos_atraso, criado_em) VALUES (1, 'A', 15, now())",
    "INSERT INTO usuarios (id, loja_id, nome, email, senha_hash, perfil, ativo) VALUES (1, 1, 'Dono', 'dono@teste.dev', 'x', 'DONO', true)",
    "INSERT INTO produtos (id, loja_id, nome, preco_centavos, unidade, tipo, estoque_minimo, vendavel, ativo, remocoes) VALUES (1, 1, 'Suco', 700, 'UN', 'UNIDADE', 0, true, true, '[]')",
    "INSERT INTO pedidos (id, loja_id, identificador, resumo, dia, numero, tipo, nome, preparo, pagamento, total_centavos, usuario_id, criado_em) VALUES (1, 1, gen_random_uuid(), 'x', '2026-03-10', 1, 'BALCAO', 'Ana', 'NA_FILA', 'A_RECEBER', 700, 1, now())",
    "INSERT INTO itens_do_pedido (id, loja_id, pedido_id, produto_id, nome, preco_centavos, unidades, remocoes, observacao) VALUES (1, 1, 1, 1, 'Suco', 700, 1, '[\"sem gelo\"]', '')",
    "INSERT INTO movimentos_de_estoque (id, loja_id, produto_id, tipo, quantidade, motivo, usuario_id, criado_em) VALUES (1, 1, 1, 'ENTRADA', 5000, '', 1, now())",
)


# E quando o caixa ganhou a devolução.
ANTES_DA_DEVOLUCAO = (
    "INSERT INTO caixas (id, loja_id, fundo_centavos, aberto_por, aberto_em, fechado_por, fechado_em) VALUES (1, 1, 1000, 1, now(), 1, now())",
    "INSERT INTO movimentos_de_caixa (id, loja_id, caixa_id, identificador, tipo, valor_centavos, motivo, usuario_id, criado_em) VALUES (1, 1, 1, gen_random_uuid(), 'SANGRIA', 100, 'Banco', 1, now())",
)


async def _linhas_gravadas(engine, tabelas: tuple[str, ...] = ("pedidos", "itens_do_pedido", "movimentos_de_estoque")) -> list[dict]:
    """A única linha de cada tabela, como está no banco agora. Sem dizer quais, as de `ANTES_DA_VENDA`."""
    async with engine.connect() as conn:
        return [dict((await conn.execute(text(f"SELECT * FROM {tabela}"))).mappings().one()) for tabela in tabelas]


@pytest_asyncio.fixture(scope="module")
async def vazio(criar_banco):
    """O banco que só recebe migrações, ainda sem nenhuma."""
    admin = create_async_engine(URL, isolation_level="AUTOCOMMIT")
    async with admin.connect() as conn:
        await conn.execute(text(f'DROP DATABASE IF EXISTS "{BANCO_MIGRADO}"'))
        await conn.execute(text(f'CREATE DATABASE "{BANCO_MIGRADO}"'))
        engine = create_async_engine(URL_MIGRADO)
        yield engine
        await engine.dispose()
        await conn.execute(text(f'DROP DATABASE "{BANCO_MIGRADO}"'))
    await admin.dispose()


@pytest_asyncio.fixture(scope="module")
async def antes_da_venda(vazio) -> list[dict]:
    """Sobe até o pedido 23 e grava uma venda daquele tempo."""
    subida = _alembic("upgrade", "8b5498892fd2")
    assert subida.returncode == 0, subida.stderr
    async with vazio.begin() as conn:
        for comando in ANTES_DA_VENDA:
            await conn.execute(text(comando))
    return await _linhas_gravadas(vazio)


@pytest_asyncio.fixture(scope="module")
async def antes_da_devolucao(vazio, antes_da_venda) -> list[dict]:
    """Sobe até o pedido 32 e grava um caixa daquele tempo."""
    subida = _alembic("upgrade", "c41e7d90ab36")
    assert subida.returncode == 0, subida.stderr
    async with vazio.begin() as conn:
        for comando in ANTES_DA_DEVOLUCAO:
            await conn.execute(text(comando))
    return await _linhas_gravadas(vazio, ("caixas", "movimentos_de_caixa"))


@pytest_asyncio.fixture(scope="module")
async def migrado(vazio, antes_da_devolucao):
    """O mesmo banco, com todas as migrações."""
    subida = _alembic("upgrade", "head")
    assert subida.returncode == 0, subida.stderr
    return vazio


async def test_as_migracoes_criam_o_mesmo_banco_que_os_modelos(migrado):
    diferencas = await _diferencas(migrado, SQLModel.metadata)
    assert not diferencas, "modelos e migrações não batem em:\n" + "\n".join(map(str, sorted(diferencas)))
    # O próprio Alembic também não vê mudança para gerar.
    conferencia = _alembic("check")
    assert conferencia.returncode == 0, conferencia.stdout + conferencia.stderr


async def test_repetir_o_comando_nao_muda_nada(migrado):
    antes = await _numeros_das_tabelas(migrado)
    repeticao = _alembic("upgrade", "head")
    assert repeticao.returncode == 0, repeticao.stderr
    assert "Running upgrade" not in repeticao.stderr
    assert await _numeros_das_tabelas(migrado) == antes


# Uma mudança no modelo sem a sua migração, e o que a comparação precisa apontar.
MUDANCAS = {
    "tabela": (lambda t: Table("mesas", t["lojas"].metadata, Column("id", Integer, primary_key=True)), ("coluna", "mesas", "id")),
    "coluna": (lambda t: t["lojas"].append_column(Column("cor", String(20))), ("coluna", "lojas", "cor")),
    "tipo": (lambda t: setattr(t["produtos"].c.preco_centavos, "type", BigInteger()), ("coluna", "produtos", "preco_centavos")),
    "obrigatoriedade": (lambda t: setattr(t["produtos"].c.categoria_id, "nullable", False), ("coluna", "produtos", "categoria_id")),
    "índice": (lambda t: Index("produtos_por_nome", t["produtos"].c.nome), ("índice", "produtos", "produtos_por_nome")),
    "unicidade": (lambda t: t["lojas"].append_constraint(UniqueConstraint("nome")), ("regra", "lojas", "lojas_nome_key")),
    "chave": (lambda t: t["categorias"].append_constraint(ForeignKeyConstraint(["ordem"], ["lojas.id"])), ("regra", "categorias", "categorias_ordem_fkey")),
    # Muda por dentro o tipo de todas as colunas que usam a lista: um Enum novo na coluna não troca o tipo que a tabela manda criar.
    "rótulo": (lambda t: [vars(c.type).update(enum_class=None, enums=[*c.type.enums, "INVENTADO"]) for tabela in t.values() for c in tabela.c if getattr(c.type, "name", None) == "perfil"], ("rótulo", "perfil", "INVENTADO")),
}


@pytest.mark.parametrize("mudanca", MUDANCAS)
async def test_mudanca_no_modelo_sem_migracao_e_percebida(migrado, mudanca):
    mudar, esperado = MUDANCAS[mudanca]
    modelos = MetaData()
    for tabela in SQLModel.metadata.sorted_tables:
        tabela.to_metadata(modelos)
    mudar(modelos.tables)
    assert esperado in {diferenca[:3] for diferenca in await _diferencas(migrado, modelos)}


async def test_voltar_uma_versao_e_recusado_e_nada_se_perde(migrado):
    antes = await _numeros_das_tabelas(migrado)
    volta = _alembic("downgrade", "-1")
    assert volta.returncode != 0
    assert RECUSA in volta.stderr + volta.stdout
    assert await _numeros_das_tabelas(migrado) == antes


async def test_a_migracao_da_venda_nao_mexe_no_que_ja_estava_gravado(migrado, antes_da_venda):
    novos = [{"cliente_id": None, "telefone": None, "endereco": None, "taxa_de_entrega_centavos": 0}, {"adicionais": [], "custo_centavos": None}, {"pedido_id": None}]
    assert await _linhas_gravadas(migrado) == [linha | campos for linha, campos in zip(antes_da_venda, novos, strict=True)]


async def test_a_migracao_do_cancelamento_nao_mexe_no_que_ja_estava_gravado(migrado, antes_da_devolucao):
    novos = [{f"devolvido_{forma}_centavos": 0 for forma in ("dinheiro", "pix", "debito", "credito")}, {"forma": None, "pedido_id": None}]
    assert await _linhas_gravadas(migrado, ("caixas", "movimentos_de_caixa")) == [linha | campos for linha, campos in zip(antes_da_devolucao, novos, strict=True)]


async def test_a_migracao_das_senhas_nao_tira_ninguem_do_sistema(migrado, antes_da_venda):
    # Zero é o que vale para a sessão que não diz a versão: a de quem entrou antes da migração.
    assert [pessoa["versao_da_sessao"] for pessoa in await _linhas_gravadas(migrado, ("usuarios",))] == [0]


def test_toda_migracao_recusa_voltar_ate_a_proxima_a_ser_criada(tmp_path):
    copia = shutil.copytree(BACKEND / "migrations", tmp_path / "migrations")
    config = Config()
    config.set_main_option("script_location", str(copia))

    proxima = command.revision(config, "proxima")

    migracoes = list(ScriptDirectory.from_config(config).walk_revisions())
    assert proxima.revision in {migracao.revision for migracao in migracoes}
    for migracao in migracoes:
        with pytest.raises(CommandError, match=RECUSA):
            migracao.module.downgrade()
