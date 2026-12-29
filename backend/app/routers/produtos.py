from fastapi import APIRouter, Depends, status
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session
from app.deps import Contexto, exigir_dono, get_contexto
from app.models import Category
from app.schemas.produtos import CategoriaDados, CategoriaSaida, ProdutoAlterar, ProdutoDados, ProdutoDoDono, ProdutoSaida
from app.services import produtos as regras

router = APIRouter(tags=["produtos"])


@router.get("/categorias", response_model=list[CategoriaSaida])
async def listar_categorias(contexto: Contexto = Depends(get_contexto), session: AsyncSession = Depends(get_session)) -> list[Category]:
    return await regras.listar_categorias(session, contexto.loja_id)


@router.post("/categorias", response_model=CategoriaSaida, status_code=status.HTTP_201_CREATED)
async def criar_categoria(dados: CategoriaDados, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> Category:
    return await regras.salvar_categoria(session, contexto.loja_id, dados)


@router.put("/categorias/{categoria_id}", response_model=CategoriaSaida)
async def alterar_categoria(categoria_id: int, dados: CategoriaDados, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> Category:
    return await regras.salvar_categoria(session, contexto.loja_id, dados, categoria_id)


@router.get("/produtos", response_model=list[ProdutoDoDono] | list[ProdutoSaida])
async def listar_produtos(contexto: Contexto = Depends(get_contexto), session: AsyncSession = Depends(get_session)) -> list[ProdutoDoDono] | list[ProdutoSaida]:
    return await regras.listar_produtos(session, contexto)


@router.post("/produtos", response_model=ProdutoDoDono, status_code=status.HTTP_201_CREATED)
async def criar_produto(dados: ProdutoDados, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> ProdutoDoDono:
    return await regras.salvar_produto(session, contexto.loja_id, dados)


@router.put("/produtos/{produto_id}", response_model=ProdutoDoDono)
async def alterar_produto(produto_id: int, dados: ProdutoAlterar, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> ProdutoDoDono:
    return await regras.salvar_produto(session, contexto.loja_id, dados, produto_id)
