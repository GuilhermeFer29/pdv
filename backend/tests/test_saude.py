from sqlalchemy.ext.asyncio import create_async_engine

from app import database as app_database


async def test_api_responde_e_alcanca_o_banco(client):
    resposta = await client.get("/api/saude")

    assert resposta.status_code == 200
    assert resposta.json() == {"status": "ok"}


async def test_avisa_quando_o_banco_esta_fora_do_ar(client):
    # Uma porta em que nenhum banco escuta.
    sem_banco = create_async_engine("postgresql+asyncpg://pdv:pdv-local@127.0.0.1:9/pdv")
    app_database.async_session_maker.configure(bind=sem_banco)

    resposta = await client.get("/api/saude")

    assert resposta.status_code == 503
    assert resposta.json() == {"detail": "Banco de dados fora do ar"}
