from fastapi import APIRouter, Depends
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session
from app.deps import Contexto, exigir_dono
from app.schemas.base import Dia
from app.schemas.relatorios import RelatorioSaida
from app.services import relatorios as regras

router = APIRouter(tags=["relatorios"])


@router.get("/relatorios", response_model=RelatorioSaida)
async def ver_relatorio(de: Dia, ate: Dia, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> RelatorioSaida:
    return await regras.ver_relatorio(session, contexto.loja_id, de, ate)
