"""As contas do relatório. Quem soma é o banco, sempre com o mesmo número de consultas, tenha o período um pedido ou cem mil."""
from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import JSON, BigInteger, ColumnElement, Date, cast, literal, union_all
from sqlalchemy.dialects.postgresql import aggregate_order_by, array_agg
from sqlalchemy.orm import aliased
from sqlmodel import SQLModel, func, select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import da_loja
from app.models import CashMovement, FormaPagamento, Order, OrderItem, OrderStep, Pagamento, Payment, Preparo, Product, StockMovement, TipoMovimento, TipoMovimentoCaixa, TipoPedido, User
from app.schemas.relatorios import RelatorioSaida
from app.services.pedidos import BRASILIA

# Um ano inteiro, também o bissexto.
DIAS_NO_PERIODO = 366


def _conferir(de: date, ate: date) -> None:
    motivo = None
    if ate < de:
        motivo = "A data final vem antes da inicial. Troque as datas e veja de novo"
    elif (ate - de).days >= DIAS_NO_PERIODO:
        motivo = f"O relatório vai até {DIAS_NO_PERIODO} dias de cada vez. Escolha um período menor"
    if motivo:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=motivo)


def _so_da_loja[Modelo: SQLModel](modelo: type[Modelo], loja_id: int, *filtros: ColumnElement[bool]) -> type[Modelo]:
    """A tabela como se só tivesse as linhas da loja que passam nos filtros: dela se escolhem as colunas e as somas."""
    return aliased(modelo, da_loja(modelo, loja_id).where(*filtros).subquery())


def _entre(instante: ColumnElement, de: date, ate: date) -> ColumnElement[bool]:
    """O pagamento, a devolução e a perda guardam só o instante. O dia deles é o de Brasília, como o do pedido."""
    return cast(func.timezone(BRASILIA.key, instante), Date).between(de, ate)


async def _contar_pedidos(session: AsyncSession, loja_id: int, de: date, ate: date) -> dict[str, object]:
    """O vendido e o cancelado contam no dia em que o pedido entrou, mesmo que ele tenha sido pago ou cancelado depois."""
    pedido = _so_da_loja(Order, loja_id, Order.dia.between(de, ate))
    vale = pedido.preparo != Preparo.CANCELADO
    total = pedido.total_centavos

    def somar(valor: ColumnElement[int], *condicoes: ColumnElement[bool]) -> ColumnElement[int]:
        return func.coalesce(func.sum(valor).filter(*condicoes), 0)

    # Uma linha por tipo e, sem tipo, a do total, que vem mesmo quando não há pedido nenhum.
    por_tipo = select(
        pedido.tipo, somar(total, vale).label("vendido_centavos"), func.count().filter(vale).label("pedidos"), func.round(func.coalesce(func.avg(total).filter(vale), 0)).label("medio_centavos"),
        somar(total, vale, pedido.pagamento == Pagamento.A_RECEBER).label("a_receber_centavos"), somar(total, ~vale).label("cancelado_centavos"),
        somar(pedido.taxa_de_entrega_centavos, vale).label("taxas_de_entrega_centavos"),
    ).group_by(func.rollup(pedido.tipo))
    tipos = {linha.tipo: linha for linha in (await session.exec(por_tipo)).all()}
    por_hora = select(func.extract("hour", func.timezone(BRASILIA.key, pedido.criado_em)).label("hora"), func.count().label("pedidos"), func.sum(total).label("vendido_centavos")).where(vale).group_by("hora").order_by("hora")
    passo, pessoa = _so_da_loja(OrderStep, loja_id, OrderStep.preparo == Preparo.CANCELADO), _so_da_loja(User, loja_id)
    cancelados = select(pedido.dia, pedido.numero, pedido.total_centavos, passo.motivo, pessoa.nome.label("cancelado_por"))
    cancelados = cancelados.join(passo, passo.pedido_id == pedido.id).join(pessoa, pessoa.id == passo.usuario_id).order_by(pedido.dia.desc(), pedido.numero.desc())
    return {
        "resumo": tipos[None], "tipos": [tipos.get(tipo, {"tipo": tipo}) for tipo in TipoPedido],
        "horas": (await session.exec(por_hora)).all(), "cancelamentos": (await session.exec(cancelados)).all(),
    }


async def _contar_itens(session: AsyncSession, loja_id: int, de: date, ate: date) -> dict[str, object]:
    do_periodo = da_loja(OrderItem, loja_id).join(Order, Order.id == OrderItem.pedido_id).where(Order.dia.between(de, ate), Order.preparo != Preparo.CANCELADO)
    item = aliased(OrderItem, do_periodo.subquery())
    # Cada item aparece uma vez para cada adicional dele.
    adicional = func.json_array_elements(item.adicionais, type_=JSON).column_valued("adicional", joins_implicitly=True)
    # Em coluna das grandes: 999 unidades no maior preço não cabem na comum.
    preco, custo, preco_do_adicional = [cast(valor, BigInteger) for valor in (item.preco_centavos, item.custo_centavos, adicional["preco_centavos"].as_integer())]
    unidades, vendido = func.sum(item.unidades), func.sum(preco * item.unidades)
    # O produto que mudou de nome é uma linha só, com o da última venda do período.
    nome = array_agg(aggregate_order_by(item.nome, item.id.desc()))[1]
    por_produto = select(item.produto_id, nome.label("nome"), unidades.label("unidades"), vendido.label("vendido_centavos"), func.bool_or(item.custo_centavos.is_(None)).label("sem_custo"))
    produtos = (await session.exec(por_produto.group_by(item.produto_id).order_by(unidades.desc(), vendido.desc(), item.produto_id))).all()

    # "nome", sozinho, seria o do item.
    qual = adicional["nome"].as_string().label("adicional_nome")
    por_adicional = select(qual, unidades.label("unidades"), func.sum(preco_do_adicional * item.unidades).label("vendido_centavos"))
    adicionais = (await session.exec(por_adicional.group_by("adicional_nome").order_by(unidades.desc(), "adicional_nome"))).all()

    dos_adicionais = select(func.coalesce(func.sum(preco_do_adicional), 0)).scalar_subquery()
    vendido_inteiro, gasto = func.sum((preco + dos_adicionais) * item.unidades), func.sum(custo * item.unidades)
    com_custo = select(vendido_inteiro.label("vendido_centavos"), gasto.label("custo_centavos"), (vendido_inteiro - gasto).label("ganho_centavos")).where(item.custo_centavos.is_not(None))
    ganho = (await session.exec(com_custo)).one()
    return {
        "produtos": produtos, "sem_custo": [produto.nome for produto in produtos if produto.sem_custo], "ganho": None if ganho.custo_centavos is None else ganho,
        "adicionais": [linha._asdict() | {"nome": linha.adicional_nome} for linha in adicionais],
    }


async def _contar_dinheiro(session: AsyncSession, loja_id: int, de: date, ate: date) -> dict[str, object]:
    """O recebido e o devolvido contam no dia em que o dinheiro entrou ou saiu, seja de que dia for o pedido: é assim que batem com os caixas."""
    # A correção grava partes novas com a hora dela, mas o dinheiro entrou quando o pedido foi pago: na primeira parte, mesmo que já trocada.
    entrou_em = func.min(Payment.criado_em).over(partition_by=Payment.pedido_id).label("entrou_em")
    parte = da_loja(Payment, loja_id).add_columns(entrou_em).subquery().c
    devolucao = _so_da_loja(CashMovement, loja_id, CashMovement.tipo == TipoMovimentoCaixa.DEVOLUCAO, _entre(CashMovement.criado_em, de, ate))
    entradas = select(parte.forma, parte.valor_centavos.label("entrou"), literal(0).label("saiu")).where(parte.trocado_em.is_(None), _entre(parte.entrou_em, de, ate))
    dinheiro = union_all(entradas, select(devolucao.forma, literal(0), devolucao.valor_centavos)).subquery().c
    entrou, saiu = func.coalesce(func.sum(dinheiro.entrou), 0), func.coalesce(func.sum(dinheiro.saiu), 0)
    # Uma linha por forma e, sem forma, a do total.
    por_forma = select(dinheiro.forma, entrou.label("recebido_centavos"), saiu.label("devolvido_centavos"), (entrou - saiu).label("ficou_centavos")).group_by(func.rollup(dinheiro.forma))
    formas = {linha.forma: linha for linha in (await session.exec(por_forma)).all()}
    return {"recebido": formas[None], "formas": [formas.get(forma, {"forma": forma}) for forma in FormaPagamento]}


async def _contar_perdas(session: AsyncSession, loja_id: int, de: date, ate: date) -> dict[str, object]:
    perda = _so_da_loja(StockMovement, loja_id, StockMovement.tipo == TipoMovimento.PERDA, _entre(StockMovement.criado_em, de, ate))
    produto = _so_da_loja(Product, loja_id)
    # No livro a perda é negativa, porque sai.
    por_motivo = select(perda.produto_id, produto.nome, produto.unidade, perda.motivo, (-func.sum(perda.quantidade)).label("quantidade")).join(produto, produto.id == perda.produto_id)
    por_motivo = por_motivo.group_by(perda.produto_id, produto.nome, produto.unidade, perda.motivo).order_by(produto.nome, perda.produto_id, func.sum(perda.quantidade), perda.motivo)
    return {"perdas": (await session.exec(por_motivo)).all()}


async def ver_relatorio(session: AsyncSession, loja_id: int, de: date, ate: date) -> RelatorioSaida:
    """As contas da loja entre dois dias de Brasília, os dois incluídos."""
    _conferir(de, ate)
    contas: dict[str, object] = {}
    for contar in (_contar_pedidos, _contar_itens, _contar_dinheiro, _contar_perdas):
        contas |= await contar(session, loja_id, de, ate)
    return RelatorioSaida.model_validate(contas, from_attributes=True)
