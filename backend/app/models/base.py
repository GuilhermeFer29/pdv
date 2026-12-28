"""Peças comuns às tabelas."""
from datetime import UTC, datetime

from sqlalchemy import Column, DateTime


def agora() -> datetime:
    return datetime.now(UTC)


def coluna_de_data() -> Column:
    return Column(DateTime(timezone=True), nullable=False)
