"""O que sai nas rotas da fila e do andamento do pedido."""
from pydantic import BaseModel

from app.models import Pagamento, Preparo, TipoPedido
from app.schemas.clientes import EnderecoSaida


class ItemDaFilaSaida(BaseModel):
    nome: str
    unidades: int
    # O que tirar, o que acrescentar e o que foi escrito à mão.
    remocoes: list[str]
    adicionais: list[str]
    observacao: str


class FilaDaCozinha(BaseModel):
    id: int
    numero: int
    tipo: TipoPedido
    nome: str
    mesa: str | None
    preparo: Preparo
    # Minutos inteiros desde que o pedido entrou.
    minutos: int
    atrasado: bool
    itens: list[ItemDaFilaSaida]


# O que só o dono e o atendente veem.
class FilaDoBalcao(FilaDaCozinha):
    total_centavos: int
    pagamento: Pagamento
    telefone: str | None
    endereco: EnderecoSaida | None


class AndamentoSaida(BaseModel):
    id: int
    numero: int
    preparo: Preparo
