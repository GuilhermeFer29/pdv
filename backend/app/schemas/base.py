"""Peças comuns aos formatos de entrada."""
from typing import Annotated

from pydantic import AfterValidator


def _conferir_texto(valor: str) -> str:
    # O banco não guarda o caractere nulo: sem esta recusa a rota cairia ao consultar.
    if "\x00" in valor:
        raise ValueError("Texto com caractere inválido")
    # Meio par de caracteres não vira UTF-8: guardado, derrubaria toda resposta que o trouxesse de volta.
    try:
        valor.encode("utf-8")
    except UnicodeEncodeError:
        raise ValueError("Texto com caractere inválido") from None
    return valor


# Todo texto que vem de fora usa este tipo.
Texto = Annotated[str, AfterValidator(_conferir_texto)]
