"""O que entra e o que sai nas rotas de pedidos. Dinheiro em centavos inteiros; quantidade em unidades inteiras, e não em milésimos."""
from datetime import date, datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, Field

from app.models import Pagamento, Preparo, TipoPedido
from app.schemas.base import Aparado
from app.schemas.caixa import ParteSaida


# Sem preço: quem diz o preço é o cadastro.
class ItemDoPedidoDados(BaseModel):
    produto_id: int = Field(strict=True)
    # Só número inteiro: `true` ou "2" não viram quantidade.
    unidades: int = Field(ge=1, le=999, strict=True)
    remocoes: list[Aparado] = Field(default=[], max_length=20)
    observacao: Aparado = Field(default="", max_length=140)


class PedidoDados(BaseModel):
    identificador: UUID
    tipo: TipoPedido
    nome: Aparado = Field(default="", max_length=120)
    # Texto, porque existe "Varanda 2". Só no balcão.
    mesa: Annotated[Aparado, Field(min_length=1, max_length=20)] | None = None
    itens: list[ItemDoPedidoDados] = Field(min_length=1, max_length=50)
    # O total que a tela mostrou ao cliente. Serve só para conferir com o calculado.
    total_centavos: int = Field(ge=0, strict=True)


class ItemDoPedidoSaida(BaseModel):
    nome: str
    preco_centavos: int
    unidades: int
    total_centavos: int
    remocoes: list[str]
    observacao: str


# Sem `loja_id`: a loja nunca sai na resposta.
class PedidoSaida(BaseModel):
    id: int
    numero: int
    dia: date
    tipo: TipoPedido
    nome: str
    mesa: str | None
    preparo: Preparo
    pagamento: Pagamento
    total_centavos: int
    criado_em: datetime
    registrado_por: str
    itens: list[ItemDoPedidoSaida]
    # Só as partes que valem: a que foi trocada numa correção não aparece.
    pagamentos: list[ParteSaida]
