"""O que entra e o que sai nas rotas do caixa e do pagamento. Dinheiro sempre em centavos inteiros."""
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models import FormaPagamento, TipoMovimentoCaixa
from app.schemas.base import Aparado

# Só número inteiro: `true` ou "2" não viram dinheiro. O limite passa do maior pedido possível e cabe no banco.
Centavos = Annotated[int, Field(ge=0, lt=10**15, strict=True)]
CentavosMaisQueZero = Annotated[Centavos, Field(gt=0)]


class _Entrada(BaseModel):
    # Um campo com o nome errado é recusado, em vez de o valor se perder sem aviso.
    model_config = ConfigDict(extra="forbid")


class AbrirDados(_Entrada):
    fundo_centavos: Centavos


class MovimentoDeCaixaDados(_Entrada):
    identificador: UUID
    # A devolução não se lança à mão: ela nasce do cancelamento.
    tipo: Literal[TipoMovimentoCaixa.SANGRIA, TipoMovimentoCaixa.SUPRIMENTO]
    valor_centavos: CentavosMaisQueZero
    motivo: Aparado = Field(min_length=1, max_length=200)


class FecharDados(_Entrada):
    # O caixa que a pessoa contou: o fechamento reenviado não fecha o seguinte.
    caixa_id: int = Field(strict=True)
    contado_centavos: Centavos


class ParteDados(_Entrada):
    forma: FormaPagamento
    valor_centavos: CentavosMaisQueZero
    recebido_centavos: CentavosMaisQueZero | None = None


class PagamentoDados(_Entrada):
    # Vazia só serve para o pedido de total zero: em qualquer outro, a soma não bate.
    partes: list[ParteDados] = Field(max_length=10)


class ParteSaida(BaseModel):
    forma: FormaPagamento
    valor_centavos: int
    recebido_centavos: int | None
    # Nulo quando ninguém disse quanto o cliente entregou.
    troco_centavos: int | None


# Sem `loja_id`, e sem nada que diga quanto deveria ter na gaveta: quem fecha conta antes de ver.
class CaixaSaida(BaseModel):
    id: int
    aberto_em: datetime
    aberto_por: str
    fundo_centavos: int


class MovimentoDeCaixaSaida(BaseModel):
    id: int
    tipo: TipoMovimentoCaixa
    valor_centavos: int
    motivo: str
    registrado_por: str
    criado_em: datetime


class FechamentoSaida(CaixaSaida):
    fechado_em: datetime
    fechado_por: str
    contado_centavos: int
    esperado_centavos: int
    diferenca_centavos: int
    dinheiro_centavos: int
    pix_centavos: int
    debito_centavos: int
    credito_centavos: int
    sangrias_centavos: int
    suprimentos_centavos: int
    pedidos_a_receber: int
    # O recebido de cada forma continua inteiro: aqui está o quanto dele voltou ao cliente.
    devolvido_dinheiro_centavos: int
    devolvido_pix_centavos: int
    devolvido_debito_centavos: int
    devolvido_credito_centavos: int
