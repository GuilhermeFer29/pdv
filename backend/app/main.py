from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.registro import calar_dados_de_cliente
from app.routers import auth, caixa, cancelamento, clientes, demonstracao, estoque, fila, loja, pagamentos, pedidos, produtos, relatorios, saude
from app.routers.site import montar_site


async def recusar_entrada_invalida(_: Request, erro: RequestValidationError) -> JSONResponse:
    # Diz o campo e o motivo, sem repetir o que foi enviado: pode ser uma senha, ou um texto que nem cabe na resposta.
    detalhes = [{"loc": list(item["loc"]), "msg": item["msg"], "type": item["type"]} for item in erro.errors()]
    return JSONResponse(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, content={"detail": detalhes})


def create_app() -> FastAPI:
    pasta = get_settings().pasta_do_site
    # A lista das rotas ajuda a desenvolver. Na instalação, que pode estar na internet, ela não é mostrada a ninguém.
    app = FastAPI(title="PDV Balcão", openapi_url=None if pasta else "/openapi.json")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=get_settings().cors_origins.split(","),
        allow_methods=["*"],
        allow_headers=["*"],
    )
    calar_dados_de_cliente()
    app.add_exception_handler(RequestValidationError, recusar_entrada_invalida)
    for modulo in (saude, auth, loja, produtos, estoque, clientes, pedidos, caixa, pagamentos, fila, cancelamento, relatorios):
        app.include_router(modulo.router, prefix="/api")
    if get_settings().demonstracao:
        app.include_router(demonstracao.router)
    if pasta:
        montar_site(app, pasta)
    return app


app = create_app()
