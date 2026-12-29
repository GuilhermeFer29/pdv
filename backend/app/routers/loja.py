from fastapi import APIRouter, Depends, status
from sqlmodel.ext.asyncio.session import AsyncSession

from app.config import get_settings
from app.database import get_session
from app.deps import Contexto, exigir_dono, get_contexto
from app.models import Store, User
from app.models.base import agora
from app.routers.demonstracao import TRAVA
from app.schemas.auth import CriarSenha
from app.schemas.loja import BackupSaida, LojaDados, LojaSaida, UsuarioCriar, UsuarioSaida
from app.services import backup
from app.services import loja as regras

router = APIRouter(tags=["loja"])


@router.get("/loja", response_model=LojaSaida)
async def ver_loja(contexto: Contexto = Depends(get_contexto), session: AsyncSession = Depends(get_session)) -> Store:
    return await regras.ver_loja(session, contexto.loja_id)


@router.put("/loja", response_model=LojaSaida, dependencies=TRAVA)
async def alterar_loja(dados: LojaDados, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> Store:
    return await regras.alterar_loja(session, contexto.loja_id, dados)


# Sem `async`: ler a pasta, que pode estar num disco lento, não segura os outros pedidos.
@router.get("/loja/backup", response_model=BackupSaida | None)
def ver_backup(_: Contexto = Depends(exigir_dono)) -> BackupSaida | None:
    return backup.ver_backup(get_settings().pasta_de_backup, agora())


@router.get("/usuarios", response_model=list[UsuarioSaida])
async def listar_usuarios(contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> list[User]:
    return await regras.listar_usuarios(session, contexto.loja_id)


@router.post("/usuarios", response_model=UsuarioSaida, status_code=status.HTTP_201_CREATED, dependencies=TRAVA)
async def criar_usuario(dados: UsuarioCriar, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> User:
    return await regras.criar_usuario(session, contexto.loja_id, dados, pedido_por=contexto)


@router.post("/usuarios/{usuario_id}/desativar", response_model=UsuarioSaida, dependencies=TRAVA)
async def desativar_usuario(usuario_id: int, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> User:
    return await regras.desativar_usuario(session, contexto, usuario_id)


@router.post("/usuarios/{usuario_id}/reativar", response_model=UsuarioSaida, dependencies=TRAVA)
async def reativar_usuario(usuario_id: int, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> User:
    return await regras.reativar_usuario(session, contexto, usuario_id)


@router.put("/usuarios/{usuario_id}/senha", response_model=UsuarioSaida, dependencies=TRAVA)
async def criar_senha(usuario_id: int, dados: CriarSenha, contexto: Contexto = Depends(exigir_dono), session: AsyncSession = Depends(get_session)) -> User:
    return await regras.criar_senha(session, contexto, usuario_id, dados.senha)
