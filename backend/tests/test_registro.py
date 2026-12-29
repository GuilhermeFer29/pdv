"""O que a API escreve no terminal, subida como na loja, com `uvicorn app.main:app`: ali não entra nome, telefone nem endereço de cliente."""
import asyncio
import re
import sys
from asyncio.subprocess import PIPE, STDOUT
from pathlib import Path

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app import database as app_database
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
