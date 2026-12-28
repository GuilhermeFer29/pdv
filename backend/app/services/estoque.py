"""Regras do estoque. O saldo nunca é guardado nem editado: é sempre a soma do livro de movimentos."""
from collections.abc import Collection, Iterable

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import aliased
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession
from sqlmodel.sql.expression import Select

from app.deps import Contexto, buscar_da_loja, da_loja
from app.models import Category, Product, StockMovement, TipoMovimento, TipoProduto
from app.schemas.estoque import EntradaDados, SaldoSaida

# Quantos movimentos a lista devolve, dos mais recentes para os mais antigos.
MOVIMENTOS_NA_LISTA = 100
# Quantidade é em milésimos: uma unidade inteira.
UMA_UNIDADE = 1000


def categoria_controla(produto: Product, desligadas: Collection[int | None]) -> bool:
    """A parte da categoria, que vale também para o composto. `desligadas` são as categorias da loja que não controlam estoque. Sem categoria, controla."""
    return produto.categoria_id is None or produto.categoria_id not in desligadas


def controla_estoque(produto: Product, desligadas: Collection[int | None]) -> bool:
    """O único lugar que decide se o produto tem estoque próprio: ele é vendido por unidade, e a categoria dele controla estoque."""
    return produto.tipo is TipoProduto.UNIDADE and categoria_controla(produto, desligadas)


async def segurar_desligadas(session: AsyncSession, loja_id: int, produtos: Iterable[Product]) -> set[int]:
    """Das categorias destes produtos, as que não controlam estoque. Nenhuma delas é ligada nem desligada até o fim da gravação."""
    # Quem grava trava primeiro os produtos e só depois as categorias, sempre na ordem do número. Quem liga ou desliga trava só a
    # categoria: assim ninguém fica preso à espera do outro. A trava é compartilhada: dois lançamentos na mesma categoria não se esperam.
    numeros = {produto.categoria_id for produto in produtos if produto.categoria_id is not None}
    travar = da_loja(Category, loja_id).where(Category.id.in_(numeros)).order_by(Category.id).with_for_update(read=True)
    categorias = (await session.exec(travar, execution_options={"populate_existing": True})).all()
    return {categoria.id for categoria in categorias if not categoria.controla_estoque}


def _com_desligada(loja_id: int, produto: type[Product]) -> Select[tuple[Product, int | None]]:
    """A consulta das listas: cada produto, pelo nome, e o número da categoria dele quando ela é da loja e não controla estoque."""
    desligada = da_loja(Category, loja_id).where(Category.controla_estoque.is_(False)).subquery()
    return select(produto, desligada.c.id).join(desligada, desligada.c.id == produto.categoria_id, isouter=True).order_by(produto.nome, produto.id)


def _somas_do_livro(loja_id: int, produtos: Collection[int] | None = None) -> Select[tuple[int, int]]:
    """A consulta do saldo por produto: a soma das linhas do livro, e só das linhas da loja. Produto sem linha não aparece."""
    livro = da_loja(StockMovement, loja_id).subquery()
    somas = select(livro.c.produto_id, func.sum(livro.c.quantidade).label("saldo")).group_by(livro.c.produto_id)
    return somas if produtos is None else somas.where(livro.c.produto_id.in_(produtos))


async def somar_livro(session: AsyncSession, loja_id: int, produtos: Collection[int] | None = None) -> dict[int, int]:
    """O saldo de cada produto que já teve movimento. O que nunca teve fica de fora, que é diferente de ter saldo zero."""
    return {numero: int(soma) for numero, soma in (await session.exec(_somas_do_livro(loja_id, produtos))).all()}


async def listar_com_saldo(session: AsyncSession, loja_id: int) -> tuple[list[Product], dict[int, int], set[int | None]]:
    """Numa consulta só, todos os produtos da loja, pelo nome, o saldo dos que já tiveram movimento e as categorias que não controlam estoque."""
    produto, somas = aliased(Product, da_loja(Product, loja_id).subquery()), _somas_do_livro(loja_id).subquery()
    consulta = _com_desligada(loja_id, produto).add_columns(somas.c.saldo).join(somas, somas.c.produto_id == produto.id, isouter=True)
    linhas = (await session.exec(consulta)).all()
    saldos = {achado.id: int(saldo) for achado, _, saldo in linhas if saldo is not None}
    return [achado for achado, *_ in linhas], saldos, {desligada for _, desligada, _ in linhas}


def calcular_disponivel(produto: Product, gasto: dict[int, int], saldos: dict[int, int], produtos: dict[int, Product], desligadas: Collection[int | None]) -> tuple[int | None, str]:
    """Quantas unidades inteiras do produto ainda dá para vender, e a situação. `gasto` é quanto uma unidade vendida tira de cada produto do estoque."""
    if not categoria_controla(produto, desligadas):
        return None, "ok"
    # O que nunca teve movimento, ou é de uma categoria que não controla estoque, não limita nem avisa. Sem nenhum controlado, vende sem limite.
    controlados = [numero for numero in gasto if numero in saldos and controla_estoque(produtos[numero], desligadas)]
    disponivel = min((max(saldos[numero], 0) // gasto[numero] for numero in controlados), default=None)
    if disponivel == 0:
        return disponivel, "esgotado"
    return disponivel, "acabando" if any(saldos[numero] <= produtos[numero].estoque_minimo for numero in controlados) else "ok"


def _montar_saldo(produto: Product, saldo: int | None) -> SaldoSaida:
    if saldo is None:
        situacao = "sem_contagem"
    else:
        situacao = "esgotado" if saldo <= 0 else "acabando" if saldo <= produto.estoque_minimo else "ok"
    return SaldoSaida(produto_id=produto.id, nome=produto.nome, categoria_id=produto.categoria_id, unidade=produto.unidade, saldo=saldo or 0, estoque_minimo=produto.estoque_minimo, situacao=situacao)


async def listar_saldos(session: AsyncSession, loja_id: int) -> list[SaldoSaida]:
    """Duas consultas, tenha a loja um produto ou mil: os produtos ativos, de onde saem só os que controlam estoque, e a soma do livro."""
    produto = aliased(Product, da_loja(Product, loja_id).subquery())
    linhas, saldos = (await session.exec(_com_desligada(loja_id, produto).where(produto.ativo))).all(), await somar_livro(session, loja_id)
    return [_montar_saldo(achado, saldos.get(achado.id)) for achado, desligada in linhas if controla_estoque(achado, {desligada})]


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
    # A categoria é lida só depois da trava do produto, que pode ter acabado de mudar de categoria.
    desligadas = await segurar_desligadas(session, contexto.loja_id, [produto])
    if not controla_estoque(produto, desligadas):
        composto = "Produto composto não tem estoque próprio: lance nos ingredientes"
        motivo = composto if categoria_controla(produto, desligadas) else "A categoria deste produto não controla estoque"
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=motivo)
    quantidade = dados.quantidade
    if tipo is TipoMovimento.PERDA:
        quantidade = -quantidade
    elif tipo is TipoMovimento.CONTAGEM:
        # Mesmo quando a diferença é zero a linha entra: fica o registro de que contou.
        quantidade -= (await somar_livro(session, contexto.loja_id, [produto.id])).get(produto.id, 0)
    movimento = StockMovement(loja_id=contexto.loja_id, produto_id=produto.id, tipo=tipo, quantidade=quantidade, motivo=dados.motivo, usuario_id=contexto.usuario.id)
    session.add(movimento)
    await session.commit()
    return movimento
