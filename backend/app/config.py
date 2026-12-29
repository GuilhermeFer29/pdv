from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import BeforeValidator, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


# Só o endereço do banco: as migrações precisam dele, e não do segredo das sessões.
class DatabaseSettings(BaseSettings):
    # Sem repetir os valores no erro: quando falta uma configuração, ele mostraria o `.env` inteiro, com a SENHA_INICIAL que é só do `scripts.semear`.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    database_url: str = "postgresql+asyncpg://pdv:pdv-local@127.0.0.1:55433/pdv"


class Settings(DatabaseSettings):
    cors_origins: str = "http://localhost:5173"
    # Assina as sessões. Sem ele, ou com menos de 32 caracteres, sem contar os espaços das pontas, a API não sobe.
    jwt_secret: str = Field(min_length=32, pattern=r"\S.{30,}\S")
    # Só na instalação: onde estão o site montado e as cópias do banco. Sem elas, a API não entrega o site nem fala de backup.
    pasta_do_site: Path | None = None
    pasta_de_backup: Path | None = None
    # A loja de demonstração (docs/instalar.md). Só "sim", escrito assim, liga: qualquer outro valor é uma loja comum.
    demonstracao: Annotated[bool, BeforeValidator(lambda valor: valor == "sim")] = False


@lru_cache
def get_settings() -> Settings:
    return Settings()
