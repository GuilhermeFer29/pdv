from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session
from app.deps import Contexto, exigir_dono, get_contexto
from app.routers.demonstracao import TRAVA
from app.schemas.auth import Entrar, Eu, Sessao, TrocarSenha
from app.services.auth import abrir_sessao, descrever, trocar_a_propria_senha

router = APIRouter(tags=["acesso"])


@router.post("/entrar", response_model=Sessao)
async def entrar(dados: Entrar, session: AsyncSession = Depends(get_session)) -> Sessao:
    sessao = await abrir_sessao(session, dados.email, dados.senha)
    if sessao is None:
        # A mesma resposta para e-mail desconhecido, senha errada e acesso desativado: não revela quem tem cadastro.
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="E-mail ou senha incorretos")
    return sessao


@router.get("/eu", response_model=Eu)
async def ver_quem_entrou(contexto: Contexto = Depends(get_contexto), session: AsyncSession = Depends(get_session)) -> Eu:
    return await descrever(session, contexto.usuario)


@router.put("/eu/senha", response_model=Sessao, dependencies=TRAVA)
async def trocar_a_senha(dados: TrocarSenha, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> Sessao:
    return await trocar_a_propria_senha(session, contexto, dados)
