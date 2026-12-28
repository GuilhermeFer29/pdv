"""O tipo `Texto` recusa o que o banco não guarda ou o que não volta numa resposta."""
import pytest
from pydantic import BaseModel, TypeAdapter, ValidationError

from app.schemas.base import Texto

MEIO_PAR = "sem cebola\ud800"


class _Formato(BaseModel):
    nome: Texto
    botoes: list[Texto] = []
    por_nome: dict[str, Texto] = {}


@pytest.mark.parametrize("estragado", [MEIO_PAR, "sem\x00cebola"], ids=["meio par de caracteres", "caractere nulo"])
@pytest.mark.parametrize("onde", ["nome", "botoes", "por_nome"])
def test_recusa_texto_estragado_em_qualquer_lugar(onde, estragado):
    dados = {"nome": "X-bacon", "botoes": ["sem cebola"], "por_nome": {"a": "b"}}
    dados[onde] = {"nome": estragado, "botoes": ["sem cebola", estragado], "por_nome": {"a": estragado}}[onde]

    with pytest.raises(ValidationError):
        _Formato.model_validate(dados)


def test_recusa_texto_estragado_numa_lista_solta():
    with pytest.raises(ValidationError):
        TypeAdapter(list[Texto]).validate_python([MEIO_PAR])


def test_aceita_acento_e_emoji():
    certo = _Formato.model_validate({"nome": "Pão de queijo 🧀", "botoes": ["sem açúcar", "bem passado 🔥"]})

    assert certo.nome == "Pão de queijo 🧀" and certo.botoes == ["sem açúcar", "bem passado 🔥"]
