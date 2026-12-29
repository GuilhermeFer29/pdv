from fastapi import APIRouter, Depends, Response, status
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session
from app.deps import Contexto, exigir_balcao
from app.schemas.caixa import PagamentoDados
from app.schemas.pedidos import PedidoSaida
from app.services import pagamentos as regras

router = APIRouter(tags=["pagamentos"])


@router.post("/pedidos/{pedido_id}/pagamento", response_model=PedidoSaida, status_code=status.HTTP_201_CREATED)
async def receber(pedido_id: int, dados: PagamentoDados, resposta: Response, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> PedidoSaida:
    pedido, novo = await regras.receber(session, contexto, pedido_id, dados)
    if not novo:
        resposta.status_code = status.HTTP_200_OK
    return pedido


@router.put("/pedidos/{pedido_id}/pagamento", response_model=PedidoSaida)
async def corrigir(pedido_id: int, dados: PagamentoDados, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> PedidoSaida:
    return await regras.corrigir(session, contexto, pedido_id, dados)
