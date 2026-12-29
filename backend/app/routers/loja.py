from fastapi import APIRouter, Depends, status
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session
from app.deps import Contexto, exigir_dono, get_contexto
from app.models import Store, User
from app.schemas.auth import CriarSenha
from app.schemas.loja import LojaDados, LojaSaida, UsuarioCriar, UsuarioSaida
from app.services import loja as regras

router = APIRouter(tags=["loja"])


@router.get("/loja", response_model=LojaSaida)
async def ver_loja(contexto: Contexto = Depends(get_contexto), session: AsyncSession = Depends(get_session)) -> Store:
    return await regras.ver_loja(session, contexto.loja_id)


@router.put("/loja", response_model=LojaSaida)
async def alterar_loja(dados: LojaDados, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> Store:
    return await regras.alterar_loja(session, contexto.loja_id, dados)


@router.get("/usuarios", response_model=list[UsuarioSaida])
async def listar_usuarios(contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> list[User]:
    return await regras.listar_usuarios(session, contexto.loja_id)


@router.post("/usuarios", response_model=UsuarioSaida, status_code=status.HTTP_201_CREATED)
async def criar_usuario(dados: UsuarioCriar, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> User:
    return await regras.criar_usuario(session, contexto.loja_id, dados)


@router.post("/usuarios/{usuario_id}/desativar", response_model=UsuarioSaida)
async def desativar_usuario(usuario_id: int, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> User:
    return await regras.desativar_usuario(session, contexto, usuario_id)


@router.post("/usuarios/{usuario_id}/reativar", response_model=UsuarioSaida)
async def reativar_usuario(usuario_id: int, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> User:
    return await regras.reativar_usuario(session, contexto, usuario_id)


@router.put("/usuarios/{usuario_id}/senha", response_model=UsuarioSaida)
async def criar_senha(usuario_id: int, dados: CriarSenha, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> User:
    return await regras.criar_senha(session, contexto, usuario_id, dados.senha)
