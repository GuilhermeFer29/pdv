from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://pdv:pdv-local@127.0.0.1:55433/pdv"
    cors_origins: str = "http://localhost:5173"
    # Assina as sessões. Sem ele, ou com menos de 32 caracteres, a API não sobe.
    jwt_secret: str = Field(min_length=32)


@lru_cache
def get_settings() -> Settings:
    return Settings()
