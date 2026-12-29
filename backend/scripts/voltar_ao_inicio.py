"""Apaga o que foi mexido na loja de demonstração e a recria, com o "hoje" de hoje. Uso, em `backend/`, com DEMONSTRACAO=sim na configuração: uv run python -m scripts.voltar_ao_inicio"""
import asyncio

from sqlalchemy import delete, text
from sqlmodel import SQLModel, select

from app.database import engine
from app.models import Store
from app.services.demonstracao import ler_marca
from scripts.semear import Recusa, criar_demonstracao, exigir_configuracao, tudo_ou_nada


async def voltar_ao_inicio() -> str:
    """Só no banco que tem a marca e nenhuma outra loja, e só as linhas dela. Tudo numa transação: se algo falha no meio, fica a demonstração de antes."""
    exigir_configuracao()
    async with tudo_ou_nada() as session:
        # Toda chamada da API começa por ler quem é a pessoa. Presa esta tabela, as que estão no meio terminam, e as que chegam esperam a loja nova.
        await session.exec(text("SET LOCAL lock_timeout = '20s'"))
        await session.exec(text("LOCK TABLE usuarios IN ACCESS EXCLUSIVE MODE"))
        await session.exec(text("LOCK TABLE lojas IN SHARE ROW EXCLUSIVE MODE"))
        loja_id = await ler_marca(session)
        if loja_id is None or (await session.exec(select(Store.id).where(Store.id != loja_id).limit(1))).first() is not None:
            raise Recusa("Este banco não é só da demonstração. Nada foi apagado nem gravado.")
        for tabela in reversed(SQLModel.metadata.sorted_tables):
            if "loja_id" in tabela.c:
                await session.exec(delete(tabela).where(tabela.c.loja_id == loja_id))
        await session.exec(delete(Store).where(Store.id == loja_id))
        await criar_demonstracao(session)
    return "A demonstração voltou ao início, com o movimento até agora. Quem estava com a tela aberta entra de novo."


async def _rodar() -> None:
    try:
        print(await voltar_ao_inicio())
    finally:
        await engine.dispose()


if __name__ == "__main__":
    try:
        asyncio.run(_rodar())
    except Recusa as recusa:
        raise SystemExit(str(recusa)) from None
