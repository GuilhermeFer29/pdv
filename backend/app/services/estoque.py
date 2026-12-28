"""Regras do estoque. O saldo nunca é guardado nem editado: é sempre a soma do livro de movimentos."""
from fastapi import HTTPException, status
from sqlalchemy import func
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import Contexto, buscar_da_loja, da_loja
from app.models import Product, StockMovement, TipoMovimento, TipoProduto
from app.schemas.estoque import EntradaDados, SaldoSaida

# Quantos movimentos a lista devolve, dos mais recentes para os mais antigos.
MOVIMENTOS_NA_LISTA = 100


async def _somar_livro(session: AsyncSession, loja_id: int, produto_id: int | None = None) -> dict[int, int]:
    """O saldo por produto: a soma das linhas do livro, e só das linhas da loja. Produto sem linha não aparece."""
    livro = da_loja(StockMovement, loja_id).subquery()
    somas = select(livro.c.produto_id, func.sum(livro.c.quantidade)).group_by(livro.c.produto_id)
    if produto_id is not None:
        somas = somas.where(livro.c.produto_id == produto_id)
    return {numero: int(soma) for numero, soma in (await session.exec(somas)).all()}


def _montar_saldo(produto: Product, saldo: int) -> SaldoSaida:
    situacao = "esgotado" if saldo <= 0 else "acabando" if saldo <= produto.estoque_minimo else "ok"
    return SaldoSaida(produto_id=produto.id, nome=produto.nome, unidade=produto.unidade, saldo=saldo, estoque_minimo=produto.estoque_minimo, situacao=situacao)


async def listar_saldos(session: AsyncSession, loja_id: int) -> list[SaldoSaida]:
    """Duas consultas, tenha a loja um produto ou mil: os produtos ativos que têm prateleira e a soma do livro."""
    com_prateleira = da_loja(Product, loja_id).where(Product.tipo == TipoProduto.UNIDADE, Product.ativo).order_by(Product.nome, Product.id)
    produtos, saldos = (await session.exec(com_prateleira)).all(), await _somar_livro(session, loja_id)
    return [_montar_saldo(produto, saldos.get(produto.id, 0)) for produto in produtos]


async def listar_movimentos(session: AsyncSession, loja_id: int, produto_id: int | None = None) -> list[StockMovement]:
    consulta = da_loja(StockMovement, loja_id)
    if produto_id is not None:
        # O produto de outra loja recebe o mesmo 404 de um que não existe.
        produto = await buscar_da_loja(session, Product, produto_id, loja_id, "Produto não encontrado")
        consulta = consulta.where(StockMovement.produto_id == produto.id)
    return list((await session.exec(consulta.order_by(StockMovement.id.desc()).limit(MOVIMENTOS_NA_LISTA))).all())


async def lancar(session: AsyncSession, contexto: Contexto, tipo: TipoMovimento, dados: EntradaDados) -> StockMovement:
    """Escreve uma linha no livro. A perda entra negativa; a contagem informa o total contado e entra como a diferença para o saldo."""
    produto = await buscar_da_loja(session, Product, dados.produto_id, contexto.loja_id, "Produto não encontrado")
    # Segura o produto até o fim da gravação: dois lançamentos nele ao mesmo tempo entram um depois do outro, e a segunda
    # contagem já calcula a diferença com o saldo que a primeira deixou. Também confere o tipo como ele está agora.
    travar = da_loja(Product, contexto.loja_id).where(Product.id == produto.id).with_for_update(key_share=True)
    produto = (await session.exec(travar, execution_options={"populate_existing": True})).one()
    if produto.tipo is TipoProduto.COMPOSTO:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Produto composto não tem estoque próprio: lance nos ingredientes")
    quantidade = dados.quantidade
    if tipo is TipoMovimento.PERDA:
        quantidade = -quantidade
    elif tipo is TipoMovimento.CONTAGEM:
        # Mesmo quando a diferença é zero a linha entra: fica o registro de que contou.
        quantidade -= (await _somar_livro(session, contexto.loja_id, produto.id)).get(produto.id, 0)
    movimento = StockMovement(loja_id=contexto.loja_id, produto_id=produto.id, tipo=tipo, quantidade=quantidade, motivo=dados.motivo, usuario_id=contexto.usuario.id)
    session.add(movimento)
    await session.commit()
    return movimento
