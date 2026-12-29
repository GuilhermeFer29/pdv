from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


# Só o endereço do banco: as migrações precisam dele, e não do segredo das sessões.
class DatabaseSettings(BaseSettings):
    # Sem repetir os valores no erro: quando falta uma configuração, ele mostraria o `.env` inteiro, com a SENHA_INICIAL que é só do `scripts.semear`.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    database_url: str = "postgresql+asyncpg://pdv:pdv-local@127.0.0.1:55433/pdv"


class Settings(DatabaseSettings):
    cors_origins: str = "http://localhost:5173"
    # Assina as sessões. Sem ele, ou com menos de 32 caracteres, a API não sobe.
    jwt_secret: str = Field(min_length=32)


@lru_cache
def get_settings() -> Settings:
    return Settings()
