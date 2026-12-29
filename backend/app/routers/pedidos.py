from fastapi import APIRouter, Depends, Response, status
from fastapi.responses import JSONResponse
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session
from app.deps import Contexto, exigir_balcao
from app.schemas.base import Dia
from app.schemas.pedidos import PedidoDados, PedidoSaida
from app.services import pedidos as regras

router = APIRouter(tags=["pedidos"])


@router.post("/pedidos", response_model=PedidoSaida, status_code=status.HTTP_201_CREATED)
async def registrar_pedido(dados: PedidoDados, resposta: Response, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> PedidoSaida | JSONResponse:
    try:
        pedido, novo = await regras.registrar_pedido(session, contexto, dados)
    except regras.TotalDiferente as erro:
        # Além da mensagem, o total certo num campo próprio, para a tela mostrar.
        aviso = {"detail": "O total mudou. Confirme o valor certo com o cliente", "total_centavos": erro.total_centavos}
        return JSONResponse(status_code=status.HTTP_409_CONFLICT, content=aviso)
    if not novo:
        resposta.status_code = status.HTTP_200_OK
    return pedido


@router.get("/clientes/{cliente_id}/pedidos", response_model=list[PedidoSaida])
async def listar_ultimos_do_cliente(cliente_id: int, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> list[PedidoSaida]:
    return await regras.listar_ultimos_do_cliente(session, contexto.loja_id, cliente_id)


@router.get("/produtos/mais-vendidos", response_model=list[int])
async def listar_mais_vendidos(contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> list[int]:
    return await regras.listar_mais_vendidos(session, contexto.loja_id)


@router.get("/pedidos", response_model=list[PedidoSaida])
async def listar_do_dia(dia: Dia | None = None, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> list[PedidoSaida]:
    return await regras.listar_do_dia(session, contexto.loja_id, dia)


# Antes da rota com o número, que tomaria "a-receber" por um.
@router.get("/pedidos/a-receber", response_model=list[PedidoSaida])
async def listar_a_receber(contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> list[PedidoSaida]:
    return await regras.listar_a_receber(session, contexto.loja_id)


@router.get("/pedidos/{pedido_id}", response_model=PedidoSaida)
async def ver_pedido(pedido_id: int, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> PedidoSaida:
    return await regras.ver_pedido(session, contexto.loja_id, pedido_id)
