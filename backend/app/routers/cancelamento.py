from fastapi import APIRouter, Depends
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session
from app.deps import Contexto, exigir_balcao
from app.schemas.pedidos import CancelarDados, PedidoSaida
from app.services import cancelamento as regras

router = APIRouter(tags=["cancelamento"])


@router.post("/pedidos/{pedido_id}/cancelar", response_model=PedidoSaida)
async def cancelar(pedido_id: int, dados: CancelarDados, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> PedidoSaida:
    return await regras.cancelar(session, contexto, pedido_id, dados)
