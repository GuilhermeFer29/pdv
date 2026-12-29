"""O que entra e o que sai nas rotas de pedidos. Dinheiro em centavos inteiros; quantidade em unidades inteiras, e não em milésimos."""
from datetime import date, datetime
from typing import Annotated
from uuid import UUID

from pydantic import AfterValidator, BaseModel, BeforeValidator, Field

from app.models import Pagamento, Preparo, TipoPedido
from app.schemas.base import Aparado, Texto
from app.schemas.caixa import ParteSaida
from app.schemas.clientes import EnderecoDados, EnderecoSaida


def _sem_repetir(nomes: list[str]) -> list[str]:
    if len(set(nomes)) != len(nomes):
        raise ValueError("O mesmo nome não aparece duas vezes")
    return nomes


def _vazio_e_nulo(valor: object) -> object:
    return None if isinstance(valor, str) and not valor.strip() else valor


# Botões do cadastro do produto, escolhidos pelo nome.
Escolhidos = Annotated[list[Aparado], Field(max_length=20), AfterValidator(_sem_repetir)]


# No que o pedido recebe, `extra="forbid"` recusa o campo com nome errado: ignorado, o recado do cliente se perderia sem ninguém saber.
class EnderecoDoPedidoDados(EnderecoDados, extra="forbid"):
    pass


# Sem preço: quem diz o preço é o cadastro.
class ItemDoPedidoDados(BaseModel, extra="forbid"):
    produto_id: int = Field(strict=True)
    # Só número inteiro: `true` ou "2" não viram quantidade.
    unidades: int = Field(ge=1, le=999, strict=True)
    remocoes: Escolhidos = []
    adicionais: Escolhidos = []
    observacao: Aparado = Field(default="", max_length=140)


class PedidoDados(BaseModel, extra="forbid"):
    identificador: UUID
    tipo: TipoPedido
    nome: Aparado = Field(default="", max_length=120)
    # Texto, porque existe "Varanda 2". Só no balcão.
    mesa: Annotated[Annotated[Aparado, Field(max_length=20)] | None, BeforeValidator(_vazio_e_nulo)] = None
    cliente_id: int | None = Field(default=None, strict=True)
    # Só na entrega. Vem inteiro, e não pelo número: o cliente pode pedir em outro lugar hoje.
    endereco: EnderecoDoPedidoDados | None = None
    # Só na entrega, até R$ 999,99. O atendente escreve: muda de um bairro para outro.
    taxa_de_entrega_centavos: int = Field(default=0, ge=0, le=99_999, strict=True)
    itens: list[ItemDoPedidoDados] = Field(min_length=1, max_length=50)
    # O total que a tela mostrou ao cliente. Serve só para conferir com o calculado.
    total_centavos: int = Field(ge=0, strict=True)


class CancelarDados(BaseModel, extra="forbid"):
    motivo: Aparado = Field(min_length=1, max_length=200)
    # Sem valor padrão: é ele que decide se o estoque volta ou vira perda.
    lanche_feito: bool = Field(strict=True)
    # Só para o atendente cancelar um pedido pago. O e-mail diz de qual dono é a senha, quando a loja tem mais de um.
    senha_do_dono: Texto | None = Field(default=None, max_length=128)
    email_do_dono: Aparado | None = Field(default=None, max_length=254)


class AdicionalVendidoSaida(BaseModel):
    nome: str
    preco_centavos: int


class ItemDoPedidoSaida(BaseModel):
    produto_id: int
    nome: str
    # Só do produto: o total soma os adicionais.
    preco_centavos: int
    unidades: int
    total_centavos: int
    remocoes: list[str]
    adicionais: list[AdicionalVendidoSaida]
    observacao: str


class CancelamentoSaida(BaseModel):
    motivo: str
    lanche_feito: bool
    cancelado_por: str
    # O dono da senha. Nulo quando ela não foi precisa.
    autorizado_por: str | None
    cancelado_em: datetime


# Sem `loja_id`: a loja nunca sai na resposta.
class PedidoSaida(BaseModel):
    id: int
    numero: int
    dia: date
    tipo: TipoPedido
    nome: str
    mesa: str | None
    cliente_id: int | None
    telefone: str | None
    endereco: EnderecoSaida | None
    preparo: Preparo
    pagamento: Pagamento
    taxa_de_entrega_centavos: int
    # Os itens e a taxa.
    total_centavos: int
    criado_em: datetime
    registrado_por: str
    itens: list[ItemDoPedidoSaida]
    # Só as partes que valem: a que foi trocada numa correção não aparece.
    pagamentos: list[ParteSaida]
    cancelamento: CancelamentoSaida | None
