from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session

router = APIRouter(tags=["saude"])


@router.get("/saude")
async def verificar_saude(session: AsyncSession = Depends(get_session)) -> dict[str, str]:
    try:
        await session.exec(text("SELECT 1"))
    except (SQLAlchemyError, OSError):
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Banco de dados fora do ar") from None
    return {"status": "ok"}
