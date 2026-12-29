"""Peças comuns aos formatos de entrada."""
import re
from datetime import date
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


def _conferir_dia(valor: str) -> str:
    # Sem esta recusa, um número solto valeria como os segundos desde 1970: `?dia=0` traria um dia vazio, em vez de um aviso.
    if not re.fullmatch("[0-9]{4}-[0-9]{2}-[0-9]{2}", valor):
        raise ValueError("Escreva o dia com ano, mês e dia, como 2026-03-10")
    return valor


# Todo texto que vem de fora usa este tipo.
Texto = Annotated[str, AfterValidator(_conferir_texto)]
# Os espaços das pontas saem antes da conferência de tamanho: um nome só de espaços é um nome vazio.
Aparado = Annotated[Texto, BeforeValidator(_aparar)]
# Um dia escrito no endereço, depois do `?`.
Dia = Annotated[date, BeforeValidator(_conferir_dia)]
