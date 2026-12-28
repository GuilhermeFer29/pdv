"""Peças comuns aos formatos de entrada."""
from typing import Annotated

from pydantic import AfterValidator


def _conferir_texto(valor: str) -> str:
    # O banco não guarda o caractere nulo: sem esta recusa a rota cairia ao consultar.
    if "\x00" in valor:
        raise ValueError("Texto com caractere inválido")
    return valor


# Todo texto que vem de fora usa este tipo.
Texto = Annotated[str, AfterValidator(_conferir_texto)]
