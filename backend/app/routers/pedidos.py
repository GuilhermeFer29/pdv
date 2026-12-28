from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session
from app.deps import Contexto, exigir_balcao
from app.schemas.pedidos import PedidoDados, PedidoSaida
from app.services import pedidos as regras

router = APIRouter(tags=["pedidos"])


@router.post("/pedidos", response_model=PedidoSaida, status_code=status.HTTP_201_CREATED)
async def registrar_pedido(dados: PedidoDados, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> PedidoSaida | JSONResponse:
    try:
        return await regras.registrar_pedido(session, contexto, dados)
    except regras.TotalDiferente as erro:
        # Além da mensagem, o total certo num campo próprio, para a tela mostrar.
        aviso = {"detail": "O total mudou. Confirme o valor certo com o cliente", "total_centavos": erro.total_centavos}
        return JSONResponse(status_code=status.HTTP_409_CONFLICT, content=aviso)


@router.get("/pedidos/{pedido_id}", response_model=PedidoSaida)
async def ver_pedido(pedido_id: int, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> PedidoSaida:
    return await regras.ver_pedido(session, contexto.loja_id, pedido_id)
