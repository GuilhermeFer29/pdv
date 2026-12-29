"""O site montado, entregue pela própria API. Só na instalação: em desenvolvimento quem o entrega é o Vite."""
from pathlib import Path

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, Response, status


def _conferir_sempre(request: Request, response: Response) -> None:
    # Um endereço da API que não existe é erro da API, mesmo aberto no navegador: a página no lugar dele esconderia o erro.
    if f"{request.url.path}/".startswith("/api/"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    # O navegador pergunta antes de usar a página que guardou: depois de uma atualização, abre a nova.
    response.headers["Cache-Control"] = "no-cache"


def _guardar(response: Response) -> None:
    # O Vite sorteia outro nome quando o conteúdo destes arquivos muda.
    response.headers["Cache-Control"] = "public, max-age=31536000, immutable"


def montar_site(app: FastAPI, pasta: Path) -> None:
    """As rotas da API vêm sempre antes. Qualquer outro endereço aberto no navegador é uma tela, e recebe a página. Sem a página na pasta, a API não sobe."""
    telas = APIRouter(dependencies=[Depends(_conferir_sempre)])
    telas.frontend("/", directory=pasta, fallback="index.html")
    de_nome_sorteado = APIRouter(dependencies=[Depends(_guardar)])
    de_nome_sorteado.frontend("/assets", directory=pasta / "assets", fallback=None)
    app.include_router(telas)
    app.include_router(de_nome_sorteado)
