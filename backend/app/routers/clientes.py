from fastapi import APIRouter, Depends, status
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session
from app.deps import Contexto, exigir_balcao
from app.schemas.base import Aparado
from app.schemas.clientes import ClienteDados, ClienteSaida
from app.services import clientes as regras

router = APIRouter(tags=["clientes"])


@router.get("/clientes", response_model=list[ClienteSaida])
async def buscar_clientes(busca: Aparado = "", contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> list[ClienteSaida]:
    return await regras.buscar_clientes(session, contexto.loja_id, busca)


@router.post("/clientes", response_model=ClienteSaida, status_code=status.HTTP_201_CREATED)
async def criar_cliente(dados: ClienteDados, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> ClienteSaida:
    return await regras.salvar_cliente(session, contexto.loja_id, dados)


@router.put("/clientes/{cliente_id}", response_model=ClienteSaida)
async def alterar_cliente(cliente_id: int, dados: ClienteDados, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> ClienteSaida:
    return await regras.salvar_cliente(session, contexto.loja_id, dados, cliente_id)
