"""As rotas da demonstração, que só existem com DEMONSTRACAO=sim (app/main.py), e a trava que ela põe nas rotas dos outros."""
from fastapi import APIRouter, Depends, Response
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session
from app.deps import Contexto, get_contexto
from app.schemas.auth import Sessao, VerComo
from app.services import demonstracao as regras

router = APIRouter(tags=["demonstracao"])


async def travar(_: Contexto = Depends(get_contexto), session: AsyncSession = Depends(get_session)) -> None:
    await regras.recusar_mudanca(session)


# Vai em toda rota que muda a loja, as pessoas ou as senhas, assim: `dependencies=TRAVA`. Numa loja comum não faz nada, nem consulta.
TRAVA = [Depends(travar)]


@router.post("/api/demonstracao/entrar", response_model=Sessao)
async def ver_como(dados: VerComo, session: AsyncSession = Depends(get_session)) -> Sessao:
    return await regras.abrir_sessao(session, dados.perfil)


# Fica no lugar do arquivo de mesmo nome do site, que é vazio: a página já abre sabendo, e uma loja comum não pergunta nada à API.
@router.get("/demonstracao.js", include_in_schema=False)
async def avisar_o_site(session: AsyncSession = Depends(get_session)) -> Response:
    ligada = await regras.achar_loja(session) is not None
    return Response("document.documentElement.dataset.demonstracao = 'sim';" if ligada else "", media_type="text/javascript", headers={"Cache-Control": "no-cache"})
