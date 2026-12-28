"""Regras do cadastro de categorias e de produtos."""
from collections import defaultdict

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import MAIOR_ID, buscar_da_loja, da_loja
from app.models import Addon, Category, Product, RecipeItem, TipoProduto
from app.schemas.produtos import CategoriaDados, ProdutoDados, ProdutoSaida


async def listar_categorias(session: AsyncSession, loja_id: int) -> list[Category]:
    return list((await session.exec(da_loja(Category, loja_id).order_by(Category.ordem, Category.nome, Category.id))).all())


async def salvar_categoria(session: AsyncSession, loja_id: int, dados: CategoriaDados, categoria_id: int | None = None) -> Category:
    """Sem número, cria a categoria; com número, altera a que já existe na loja."""
    categoria = Category(loja_id=loja_id) if categoria_id is None else await buscar_da_loja(session, Category, categoria_id, loja_id, "Categoria não encontrada")
    session.add(categoria.sqlmodel_update(dados.model_dump()))
    try:
        await session.commit()
    except IntegrityError:
        # Quem garante o nome único na loja é o banco: vale também para dois cadastros ao mesmo tempo.
        await session.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Já existe uma categoria com esse nome") from None
    return categoria


def _montar(produto: Product, receita: list[RecipeItem], adicionais: list[Addon]) -> ProdutoSaida:
    # O composto não tem prateleira própria: ele gasta os ingredientes.
    return ProdutoSaida.model_validate(produto.model_dump() | {"controla_estoque": produto.tipo is TipoProduto.UNIDADE, "receita": receita, "adicionais": adicionais}, from_attributes=True)


async def listar_produtos(session: AsyncSession, loja_id: int) -> list[ProdutoSaida]:
    """Três consultas, tenha a loja um produto ou mil: os produtos, as receitas e os adicionais."""
    produtos = (await session.exec(da_loja(Product, loja_id).order_by(Product.nome, Product.id))).all()
    # As linhas da loja inteira, separadas por produto e na ordem em que foram gravadas.
    receitas, adicionais = defaultdict(list), defaultdict(list)
    for tabela, do_produto in ((RecipeItem, receitas), (Addon, adicionais)):
        for linha in (await session.exec(da_loja(tabela, loja_id).order_by(tabela.id))).all():
            do_produto[linha.produto_id].append(linha)
    return [_montar(produto, receitas[produto.id], adicionais[produto.id]) for produto in produtos]


def _recusar(motivo: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=motivo)


async def _conferir_ingredientes(session: AsyncSession, loja_id: int, dados: ProdutoDados, produto_id: int | None) -> None:
    """Recusa a receita e os adicionais que quebram uma regra do cadastro, e segura o que conferiu até o fim da gravação."""
    composto, na_receita = dados.tipo is TipoProduto.COMPOSTO, [item.ingrediente_id for item in dados.receita]
    if na_receita and not composto:
        raise _recusar("Produto vendido por unidade não tem receita")
    if composto and not na_receita:
        raise _recusar("Produto composto precisa de pelo menos um ingrediente")
    if len(set(na_receita)) != len(na_receita):
        raise _recusar("O mesmo ingrediente não aparece duas vezes na receita")
    if any((adicional.ingrediente_id is None) != (adicional.quantidade is None) for adicional in dados.adicionais):
        raise _recusar("No adicional, ingrediente e quantidade vêm juntos: os dois ou nenhum")
    usados = {*na_receita, *(adicional.ingrediente_id for adicional in dados.adicionais if adicional.ingrediente_id is not None)}
    if produto_id in usados:
        raise _recusar("Um produto não é ingrediente dele mesmo")
    # Trava o produto e os ingredientes até o fim da gravação, sempre na ordem do número, para duas gravações nunca
    # ficarem presas uma à espera da outra: quem grava ao mesmo tempo aguarda aqui e confere já com o que a primeira deixou.
    cabem = sorted(numero for numero in usados | {produto_id or 0} if 0 < numero <= MAIOR_ID)
    travar = da_loja(Product, loja_id).where(Product.id.in_(cabem)).order_by(Product.id).with_for_update(key_share=True)
    travados = {produto.id: produto for produto in (await session.exec(travar, execution_options={"populate_existing": True})).all()}
    # O ingrediente de outra loja recebe o mesmo 404 de um que não existe.
    if not usados <= travados.keys():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ingrediente não encontrado")
    if any(travados[numero].tipo is TipoProduto.COMPOSTO for numero in usados):
        raise _recusar("Produto composto não é ingrediente de outro produto")
    for tabela in (RecipeItem, Addon) if composto and produto_id is not None else ():
        if (await session.exec(da_loja(tabela, loja_id).where(tabela.ingrediente_id == produto_id).limit(1))).first() is not None:
            raise _recusar("Produto que já é ingrediente de outro não pode virar composto")


async def salvar_produto(session: AsyncSession, loja_id: int, dados: ProdutoDados, produto_id: int | None = None) -> ProdutoSaida:
    """Sem número, cria o produto; com número, troca o cadastro inteiro do que já existe na loja."""
    produto = Product(loja_id=loja_id) if produto_id is None else await buscar_da_loja(session, Product, produto_id, loja_id, "Produto não encontrado")
    if dados.categoria_id is not None:
        # A categoria de outra loja recebe o mesmo 404 de uma que não existe.
        await buscar_da_loja(session, Category, dados.categoria_id, loja_id, "Categoria não encontrada")
    await _conferir_ingredientes(session, loja_id, dados, produto_id)
    for tabela in (RecipeItem, Addon) if produto_id is not None else ():
        for antiga in (await session.exec(da_loja(tabela, loja_id).where(tabela.produto_id == produto_id))).all():
            await session.delete(antiga)
    session.add(produto.sqlmodel_update(dados.model_dump(exclude={"receita", "adicionais"})))
    # As linhas antigas saem do banco antes de as novas entrarem, e o produto novo ganha o seu número.
    await session.flush()
    receita = [RecipeItem(loja_id=loja_id, produto_id=produto.id, **item.model_dump()) for item in dados.receita]
    adicionais = [Addon(loja_id=loja_id, produto_id=produto.id, **adicional.model_dump()) for adicional in dados.adicionais]
    session.add_all(receita + adicionais)
    await session.commit()
    return _montar(produto, receita, adicionais)
