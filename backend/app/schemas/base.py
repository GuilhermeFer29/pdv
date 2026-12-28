"""Peças comuns aos formatos de entrada."""
from typing import Annotated

from pydantic import AfterValidator, BeforeValidator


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


def _aparar(valor: object) -> object:
    return valor.strip() if isinstance(valor, str) else valor


# Todo texto que vem de fora usa este tipo.
Texto = Annotated[str, AfterValidator(_conferir_texto)]
# Os espaços das pontas saem antes da conferência de tamanho: um nome só de espaços é um nome vazio.
Aparado = Annotated[Texto, BeforeValidator(_aparar)]
