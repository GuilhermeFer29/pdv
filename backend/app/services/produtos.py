"""Regras do cadastro de categorias e de produtos."""
from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import buscar_da_loja, da_loja
from app.models import Category, Product
from app.schemas.produtos import CategoriaDados, ProdutoDados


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


async def listar_produtos(session: AsyncSession, loja_id: int) -> list[Product]:
    return list((await session.exec(da_loja(Product, loja_id).order_by(Product.nome, Product.id))).all())


async def salvar_produto(session: AsyncSession, loja_id: int, dados: ProdutoDados, produto_id: int | None = None) -> Product:
    """Sem número, cria o produto; com número, troca o cadastro inteiro do que já existe na loja."""
    produto = Product(loja_id=loja_id) if produto_id is None else await buscar_da_loja(session, Product, produto_id, loja_id, "Produto não encontrado")
    if dados.categoria_id is not None:
        # A categoria de outra loja recebe o mesmo 404 de uma que não existe.
        await buscar_da_loja(session, Category, dados.categoria_id, loja_id, "Categoria não encontrada")
    session.add(produto.sqlmodel_update(dados.model_dump()))
    await session.commit()
    return produto
