"""O que sai na rota do relatório. Dinheiro em centavos inteiros; o que foi vendido, em unidades inteiras; a perda, em milésimos."""
from datetime import date

from pydantic import BaseModel

from app.models import FormaPagamento, TipoPedido, Unidade


class ResumoSaida(BaseModel):
    # Os pedidos não cancelados, pagos ou não, no dia em que entraram, com a taxa de entrega.
    vendido_centavos: int
    pedidos: int
    medio_centavos: int
    a_receber_centavos: int
    cancelado_centavos: int
    # A parte do vendido que não é de produto nem de adicional.
    taxas_de_entrega_centavos: int


class RecebidoSaida(BaseModel):
    recebido_centavos: int = 0
    devolvido_centavos: int = 0
    # Negativo quando voltou ao cliente mais do que entrou: o pedido de ontem cancelado hoje.
    ficou_centavos: int = 0


class FormaSaida(RecebidoSaida):
    forma: FormaPagamento


class TipoSaida(BaseModel):
    tipo: TipoPedido
    pedidos: int = 0
    vendido_centavos: int = 0


class HoraSaida(BaseModel):
    # De 0 a 23, em Brasília.
    hora: int
    pedidos: int
    vendido_centavos: int


class AdicionalDoPeriodoSaida(BaseModel):
    nome: str
    unidades: int
    vendido_centavos: int


class ProdutoDoPeriodoSaida(AdicionalDoPeriodoSaida):
    # O valor não conta os adicionais, que têm a lista deles.
    produto_id: int


class GanhoSaida(BaseModel):
    # Só dos itens com custo, com os adicionais deles. A taxa de entrega fica fora: costuma ir para quem entrega.
    vendido_centavos: int
    custo_centavos: int
    ganho_centavos: int


class PerdaSaida(BaseModel):
    produto_id: int
    nome: str
    unidade: Unidade
    motivo: str
    quantidade: int


class CancelamentoDoPeriodoSaida(BaseModel):
    dia: date
    numero: int
    total_centavos: int
    motivo: str
    cancelado_por: str


class RelatorioSaida(BaseModel):
    resumo: ResumoSaida
    # O total das formas.
    recebido: RecebidoSaida
    formas: list[FormaSaida]
    tipos: list[TipoSaida]
    # Só as horas com venda.
    horas: list[HoraSaida]
    produtos: list[ProdutoDoPeriodoSaida]
    adicionais: list[AdicionalDoPeriodoSaida]
    # Nulo quando nenhum item vendido tinha custo, que é diferente de não ter ganhado nada.
    ganho: GanhoSaida | None
    # Os produtos que têm alguma venda fora da conta do ganho.
    sem_custo: list[str]
    perdas: list[PerdaSaida]
    cancelamentos: list[CancelamentoDoPeriodoSaida]
