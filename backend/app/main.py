from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import auth, saude


def create_app() -> FastAPI:
    app = FastAPI(title="PDV Balcão")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=get_settings().cors_origins.split(","),
        allow_methods=["*"],
        allow_headers=["*"],
    )
    for modulo in (saude, auth):
        app.include_router(modulo.router, prefix="/api")
    return app


app = create_app()
