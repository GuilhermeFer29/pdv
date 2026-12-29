from fastapi import APIRouter, Depends, Response, status
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session
from app.deps import Contexto, exigir_balcao, exigir_dono
from app.schemas.caixa import AbrirDados, CaixaSaida, FecharDados, FechamentoSaida, MovimentoDeCaixaDados, MovimentoDeCaixaSaida
from app.services import caixa as regras

router = APIRouter(tags=["caixa"])


@router.get("/caixa", response_model=CaixaSaida | None)
async def ver_caixa(contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> CaixaSaida | None:
    return await regras.ver_aberto(session, contexto.loja_id)


@router.post("/caixa/abrir", response_model=CaixaSaida, status_code=status.HTTP_201_CREATED)
async def abrir_caixa(dados: AbrirDados, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> CaixaSaida:
    return await regras.abrir(session, contexto, dados)


@router.post("/caixa/movimentos", response_model=MovimentoDeCaixaSaida, status_code=status.HTTP_201_CREATED)
async def movimentar_caixa(dados: MovimentoDeCaixaDados, resposta: Response, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> MovimentoDeCaixaSaida:
    movimento, novo = await regras.movimentar(session, contexto, dados)
    if not novo:
        resposta.status_code = status.HTTP_200_OK
    return movimento


@router.post("/caixa/fechar", response_model=FechamentoSaida)
async def fechar_caixa(dados: FecharDados, contexto: Contexto = Depends(exigir_balcao), session: AsyncSession = Depends(get_session)) -> FechamentoSaida:
    return await regras.fechar(session, contexto, dados)


@router.get("/caixas", response_model=list[FechamentoSaida])
async def listar_fechamentos(contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> list[FechamentoSaida]:
    return await regras.listar_fechamentos(session, contexto.loja_id)
