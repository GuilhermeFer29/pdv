from fastapi import APIRouter, Depends, status
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session
from app.deps import Contexto, exigir_balcao, exigir_dono
from app.models import StockMovement, TipoMovimento
from app.schemas.estoque import ContagemDados, EntradaDados, MovimentoSaida, PerdaDados, SaldoSaida
from app.services import estoque as regras

router = APIRouter(prefix="/estoque", tags=["estoque"])


@router.post("/entradas", response_model=MovimentoSaida, status_code=status.HTTP_201_CREATED)
async def lancar_entrada(dados: EntradaDados, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> StockMovement:
    return await regras.lancar(session, contexto, TipoMovimento.ENTRADA, dados)


@router.post("/perdas", response_model=MovimentoSaida, status_code=status.HTTP_201_CREATED)
async def lancar_perda(dados: PerdaDados, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> StockMovement:
    return await regras.lancar(session, contexto, TipoMovimento.PERDA, dados)


@router.post("/contagens", response_model=MovimentoSaida, status_code=status.HTTP_201_CREATED)
async def lancar_contagem(dados: ContagemDados, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> StockMovement:
    return await regras.lancar(session, contexto, TipoMovimento.CONTAGEM, dados)


@router.get("/saldos", response_model=list[SaldoSaida])
async def listar_saldos(contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> list[SaldoSaida]:
    return await regras.listar_saldos(session, contexto.loja_id)


@router.get("/movimentos", response_model=list[MovimentoSaida])
async def listar_movimentos(produto_id: int | None = None, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> list[StockMovement]:
    return await regras.listar_movimentos(session, contexto.loja_id, produto_id)
