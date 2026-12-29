"""O que a API escreve no terminal, subida como na loja, com `uvicorn app.main:app`: ali não entra nome, telefone nem endereço de cliente."""
import asyncio
import logging
import re
import sys
from asyncio.subprocess import PIPE, STDOUT
from pathlib import Path

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError, PendingRollbackError

from app import database as app_database
from app.models import Customer
from app.registro import calar_dados_de_cliente
from tests.ajudas import ENDERECO, gravar, pedir, ver

BACKEND = Path(__file__).parents[1]


async def mandar(comando: str) -> None:
    async with app_database.async_session_maker() as session:
        await session.exec(text(comando))
        await session.commit()


async def test_o_erro_do_banco_nao_repete_os_valores_do_comando():
    async with app_database.engine.connect() as conn:
        with pytest.raises(DBAPIError) as erro:
            await conn.execute(text("SELECT CAST(:nome AS formato_que_nao_existe)"), {"nome": "Zefa"})
    await app_database.engine.dispose()

    assert "formato_que_nao_existe" in str(erro.value) and "Zefa" not in str(erro.value)


async def test_nem_a_busca_nem_um_erro_do_banco_deixam_dado_de_cliente_no_registro(client, dono):
    ana = (await gravar(client, dono, "clientes", nome="Zefa Quitéria", telefone="43988887777")).json()
    pedido = pedir(700, ((await gravar(client, dono, "produtos")).json(), 1), tipo="entrega", cliente_id=ana["id"], endereco=ENDERECO)
    # O próprio banco recusa o pedido, e na resposta dele vem a linha inteira.
    await mandar("ALTER TABLE pedidos ADD CONSTRAINT falha CHECK (telefone IS NULL)")
    # Porta zero: o sistema escolhe uma livre, e a API diz qual é.
    servidor = await asyncio.create_subprocess_exec(sys.executable, "-m", "uvicorn", "app.main:app", "--port", "0", cwd=BACKEND, stdout=PIPE, stderr=STDOUT)
    try:
        async with asyncio.timeout(30):
            escrito = ""
            while not (endereco := re.search(r"running on (http://[\d.:]+)", escrito)):
                escrito += (await servidor.stdout.readline()).decode()
        async with AsyncClient(base_url=endereco[1]) as http:
            achados = [await ver(http, dono, f"clientes?busca={busca}") for busca in ("Zefa", "43988887777")]
            caiu = await gravar(http, dono, **pedido)
    finally:
        servidor.terminate()
        escrito += (await servidor.communicate())[0].decode()
        await mandar("ALTER TABLE pedidos DROP CONSTRAINT falha")

    assert achados == [[ana]] * 2 and caiu.status_code == 500
    assert not [dado for dado in ("Zefa", "Quit", "8888", "Flores", "busca") if dado in escrito], escrito
    # O que serve para achar o defeito continua: quem chamou, a rota, a situação, o lugar do código, o comando e a regra que recusou.
    assert escrito.count('"GET /api/clientes HTTP/1.1" 200') == 2 and '"POST /api/pedidos HTTP/1.1" 500' in escrito
    assert all(pista in escrito for pista in ("services/pedidos.py", "INSERT INTO pedidos", "CheckViolationError", "falha"))


async def test_cada_erro_diz_o_motivo_de_verdade_sem_o_dado_do_cliente(dono, caplog):
    calar_dados_de_cliente()

    def escrever(erro: BaseException) -> str:
        caplog.clear()
        logging.getLogger("uvicorn.error").error("Exception in ASGI application", exc_info=erro)
        assert not [dado for dado in ("Zefa", "43988887777") if dado in caplog.text], caplog.text
        return caplog.text

    # O banco caiu no meio: não há valor errado nenhum para procurar.
    async with app_database.engine.connect() as conn:
        await (await conn.get_raw_connection()).driver_connection.close()
        with pytest.raises(DBAPIError) as caiu:
            await conn.execute(text("SELECT 1"))
    assert "InterfaceError: connection is closed" in escrever(caiu.value) and "não serve" not in caplog.text

    # O valor que não serve: um o banco recusa, e o outro nem chega a ser enviado. As duas mensagens o repetem.
    for valor, chega_como, erro_do_banco in (("Zefa", "text", "InvalidTextRepresentationError"), (43988887777, "integer", "DataError")):
        async with app_database.engine.connect() as conn:
            with pytest.raises(DBAPIError) as recusado:
                await conn.execute(text(f"SELECT CAST(CAST(:valor AS {chega_como}) AS integer)"), {"valor": valor})
        assert f"{erro_do_banco}: um valor que não serve" in escrever(recusado.value) and "SELECT CAST" in caplog.text

    # Um erro que nasce de outro mostra os dois, e o que o banco contou não volta na mensagem do segundo.
    async with app_database.async_session_maker() as session:
        session.add_all([Customer(loja_id=dono.loja_id, nome="Zefa", telefone="43988887777", observacao="") for _ in range(2)])
        with pytest.raises(IntegrityError) as repetido:
            await session.flush()
        with pytest.raises(PendingRollbackError) as preso:
            await session.exec(text("SELECT 1"))
    assert "UniqueViolationError: duplicate key" in escrever(repetido.value)
    assert "PendingRollbackError: a mensagem não foi escrita" in escrever(preso.value)
    nome = "Zefa"
    with pytest.raises(KeyError) as outro:
        try:
            raise repetido.value
        except IntegrityError:
            {}[nome]
    assert all(pista in escrever(outro.value) for pista in ("UniqueViolationError: duplicate key", "KeyError", "test_registro.py"))

    # O que não passou pelo banco continua inteiro.
    assert "ValueError: a conta não fecha" in escrever(ValueError("a conta não fecha"))
    await app_database.engine.dispose()
