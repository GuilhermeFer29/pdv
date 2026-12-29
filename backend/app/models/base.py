"""Peças comuns às tabelas."""
from datetime import UTC, datetime

from sqlalchemy import Column, DateTime


def agora() -> datetime:
    return datetime.now(UTC)


def coluna_de_data(obrigatoria: bool = True) -> Column:
    return Column(DateTime(timezone=True), nullable=not obrigatoria)
