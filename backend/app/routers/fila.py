from fastapi import APIRouter, Depends
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session
from app.deps import Contexto, exigir_balcao, get_contexto
from app.models import Order, Preparo
from app.schemas.fila import AndamentoSaida, FilaDaCozinha, FilaDoBalcao
from app.services import fila as regras

router = APIRouter(tags=["fila"])


@router.get("/fila", response_model=list[FilaDoBalcao] | list[FilaDaCozinha])
async def listar_fila(contexto: Contexto = Depends(get_contexto), session: AsyncSession = Depends(get_session)) -> list[FilaDoBalcao] | list[FilaDaCozinha]:
    return await regras.listar_fila(session, contexto)


@router.post("/pedidos/{pedido_id}/pronto", response_model=AndamentoSaida)
async def marcar_pronto(pedido_id: int, contexto: Contexto = Depends(get_contexto), session: AsyncSession = Depends(get_session)) -> Order:
    return await regras.andar(session, contexto, pedido_id, Preparo.PRONTO)


@router.post("/pedidos/{pedido_id}/desfazer-pronto", response_model=AndamentoSaida)
async def desfazer_pronto(pedido_id: int, contexto: Contexto = Depends(get_contexto), session: AsyncSession = Depends(get_session)) -> Order:
    return await regras.andar(session, contexto, pedido_id, Preparo.NA_FILA)


@router.post("/pedidos/{pedido_id}/entregue", response_model=AndamentoSaida)
async def marcar_entregue(pedido_id: int, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> Order:
    return await regras.andar(session, contexto, pedido_id, Preparo.ENTREGUE)
