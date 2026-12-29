"""Regras do pedido. O valor é sempre calculado aqui, com o preço do cadastro no instante do registro."""
import hashlib
from collections import defaultdict
from collections.abc import Sequence
from datetime import date, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlmodel import func, select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import Contexto, buscar_da_loja, da_loja
from app.models import Customer, Order, OrderItem, OrderStep, Pagamento, Payment, Preparo, Product, StockMovement, Store, TipoMovimento, TipoPedido, User
from app.models.base import agora
from app.schemas.pedidos import PedidoDados, PedidoSaida
from app.services.estoque import CadastroDaVenda, calcular_baixa, segurar_venda

# O dia do pedido é o de Brasília, esteja o servidor onde estiver.
BRASILIA = ZoneInfo("America/Sao_Paulo")
ULTIMOS_DO_CLIENTE = 5
MAIS_VENDIDOS, PERIODO_DOS_MAIS_VENDIDOS = 12, timedelta(days=30)


class TotalDiferente(Exception):
    """O total que a tela mostrou não é o do cadastro. Leva o certo, para o atendente avisar o cliente."""

    def __init__(self, total_centavos: int) -> None:
        super().__init__("O total enviado é diferente do calculado")
        self.total_centavos = total_centavos


def _recusar(motivo: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=motivo)


def _resumir(dados: PedidoDados) -> str:
    """O resumo do que foi enviado, já conferido. O campo que ficou no valor padrão não entra: um campo opcional criado depois não muda o resumo dos pedidos antigos."""
    return hashlib.sha256(dados.model_dump_json(exclude={"identificador"}, exclude_defaults=True).encode()).hexdigest()


def _valor(item: OrderItem) -> int:
    return (item.preco_centavos + sum(adicional["preco_centavos"] for adicional in item.adicionais)) * item.unidades


async def partes_que_valem(session: AsyncSession, loja_id: int, *pedidos: int) -> defaultdict[int, list[Payment]]:
    """As partes do pagamento de cada pedido, na ordem em que foram enviadas. A que foi trocada numa correção fica de fora."""
    partes = defaultdict(list)
    for parte in (await session.exec(da_loja(Payment, loja_id).where(Payment.pedido_id.in_(pedidos), Payment.trocado_em.is_(None)).order_by(Payment.id))).all():
        partes[parte.pedido_id].append(parte)
    return partes


async def _montar(session: AsyncSession, loja_id: int, pedidos: Sequence[Order]) -> list[PedidoSaida]:
    """Quatro consultas, seja um pedido ou vários: os itens, os pagamentos, os cancelamentos e o nome de quem registrou e de quem cancelou."""
    numeros = [pedido.id for pedido in pedidos]
    itens, partes = defaultdict(list), await partes_que_valem(session, loja_id, *numeros)
    dos_pedidos = da_loja(OrderItem, loja_id).where(OrderItem.pedido_id.in_(numeros))
    for item in (await session.exec(dos_pedidos.order_by(OrderItem.id))).all():
        itens[item.pedido_id].append(item.model_dump() | {"total_centavos": _valor(item)})
    passos = (await session.exec(da_loja(OrderStep, loja_id).where(OrderStep.pedido_id.in_(numeros), OrderStep.preparo == Preparo.CANCELADO))).all()
    pessoas = {pedido.usuario_id for pedido in pedidos} | {numero for passo in passos for numero in (passo.usuario_id, passo.autorizado_por)}
    quem = {usuario.id: usuario.nome for usuario in (await session.exec(da_loja(User, loja_id).where(User.id.in_(pessoas)))).all()}
    cancelamentos = {passo.pedido_id: passo.model_dump() | {"cancelado_por": quem[passo.usuario_id], "autorizado_por": quem.get(passo.autorizado_por), "cancelado_em": passo.criado_em} for passo in passos}
    com_troco = {numero: [parte.model_dump() | {"troco_centavos": None if parte.recebido_centavos is None else parte.recebido_centavos - parte.valor_centavos} for parte in do_pedido] for numero, do_pedido in partes.items()}
    return [PedidoSaida.model_validate(pedido.model_dump() | {"registrado_por": quem[pedido.usuario_id], "itens": itens[pedido.id], "pagamentos": com_troco.get(pedido.id, []), "cancelamento": cancelamentos.get(pedido.id)}) for pedido in pedidos]


async def ver_pedido(session: AsyncSession, loja_id: int, pedido_id: int) -> PedidoSaida:
    pedido = await buscar_da_loja(session, Order, pedido_id, loja_id, "Pedido não encontrado")
    return (await _montar(session, loja_id, [pedido]))[0]


async def listar_do_dia(session: AsyncSession, loja_id: int, dia: date | None) -> list[PedidoSaida]:
    """Todos os pedidos de um dia de Brasília, também os cancelados, do mais novo para o mais antigo. Sem dia, vale hoje."""
    do_dia = da_loja(Order, loja_id).where(Order.dia == (dia or agora().astimezone(BRASILIA).date())).order_by(Order.numero.desc())
    return await _montar(session, loja_id, (await session.exec(do_dia)).all())


async def listar_a_receber(session: AsyncSession, loja_id: int) -> list[PedidoSaida]:
    """Do mais antigo para o mais novo, na fila ou já entregues, de qualquer dia: os mesmos que o fechamento do caixa conta."""
    a_receber = da_loja(Order, loja_id).where(Order.pagamento == Pagamento.A_RECEBER, Order.preparo != Preparo.CANCELADO).order_by(Order.id)
    return await _montar(session, loja_id, (await session.exec(a_receber)).all())


async def listar_ultimos_do_cliente(session: AsyncSession, loja_id: int, cliente_id: int) -> list[PedidoSaida]:
    cliente = await buscar_da_loja(session, Customer, cliente_id, loja_id, "Cliente não encontrado")
    ultimos = da_loja(Order, loja_id).where(Order.cliente_id == cliente.id, Order.preparo != Preparo.CANCELADO).order_by(Order.id.desc()).limit(ULTIMOS_DO_CLIENTE)
    return await _montar(session, loja_id, (await session.exec(ultimos)).all())


async def listar_mais_vendidos(session: AsyncSession, loja_id: int) -> list[int]:
    """Os números dos produtos à venda que mais saíram, em unidades. No empate, vem antes o de menor número."""
    vendidos = da_loja(OrderItem, loja_id).join(Order, Order.id == OrderItem.pedido_id).join(Product, Product.id == OrderItem.produto_id)
    vendidos = vendidos.where(Order.criado_em >= agora() - PERIODO_DOS_MAIS_VENDIDOS, Order.preparo != Preparo.CANCELADO, Product.ativo, Product.vendavel).group_by(OrderItem.produto_id)
    vendidos = vendidos.order_by(func.sum(OrderItem.unidades).desc(), OrderItem.produto_id).limit(MAIS_VENDIDOS)
    return list((await session.exec(vendidos.with_only_columns(OrderItem.produto_id))).all())


def _conferir_itens(loja_id: int, dados: PedidoDados, cadastro: CadastroDaVenda) -> list[OrderItem]:
    """Recusa o que não pode ser vendido e copia do cadastro o nome, o preço e o custo de cada item e dos adicionais."""
    itens = []
    for posicao, item in enumerate(dados.itens, start=1):
        produto = cadastro.produtos.get(item.produto_id)
        if produto is None:
            # O produto de outra loja recebe o mesmo 404 de um que não existe.
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"O produto do item {posicao} não foi encontrado")
        if not (produto.ativo and produto.vendavel):
            raise _recusar(f"{produto.nome} não está à venda")
        if not set(item.remocoes) <= set(produto.remocoes):
            # Sem repetir a observação enviada: pode ser um texto pessoal.
            raise _recusar(f"{produto.nome} não tem essa observação pronta")
        do_produto = cadastro.adicionais[produto.id]
        if not set(item.adicionais) <= do_produto.keys():
            raise _recusar(f"{produto.nome} não tem esse adicional")
        adicionais = [{"nome": nome, "preco_centavos": do_produto[nome].preco_centavos} for nome in item.adicionais]
        itens.append(OrderItem(loja_id=loja_id, nome=produto.nome, preco_centavos=produto.preco_centavos, custo_centavos=produto.custo_centavos, adicionais=adicionais, **item.model_dump(exclude={"adicionais"})))
    return itens


async def _criar(session: AsyncSession, contexto: Contexto, dados: PedidoDados, resumo: str) -> Order:
    """Só com a loja travada: é a trava que faz o número do dia não se repetir nem pular."""
    cliente = None if dados.cliente_id is None else await buscar_da_loja(session, Customer, dados.cliente_id, contexto.loja_id, "Cliente não encontrado")
    cadastro = await segurar_venda(session, contexto.loja_id, dados.itens)
    itens = _conferir_itens(contexto.loja_id, dados, cadastro)
    total = sum(_valor(item) for item in itens) + dados.taxa_de_entrega_centavos
    if total != dados.total_centavos:
        # Solta as travas antes de responder.
        await session.rollback()
        raise TotalDiferente(total)
    baixa = await calcular_baixa(session, contexto.loja_id, dados.itens, cadastro)
    # A hora é lida depois das travas: quem esperou na virada da meia-noite entra no dia em que foi registrado.
    instante = agora()
    dia = instante.astimezone(BRASILIA).date()
    ultimo = (await session.exec(da_loja(Order, contexto.loja_id).where(Order.dia == dia).order_by(Order.numero.desc()).limit(1))).first()
    pedido = Order(
        loja_id=contexto.loja_id, usuario_id=contexto.usuario.id, resumo=resumo, dia=dia, numero=ultimo.numero + 1 if ultimo else 1, criado_em=instante,
        nome=dados.nome or (cliente.nome if cliente else ""), telefone=cliente.telefone if cliente else None, **dados.model_dump(exclude={"itens", "nome"}),
    )
    session.add(pedido)
    # O pedido ganha o seu número de registro, que os itens e o livro do estoque guardam.
    await session.flush()
    for item in itens:
        item.pedido_id = pedido.id
    quem = {"loja_id": contexto.loja_id, "usuario_id": contexto.usuario.id, "pedido_id": pedido.id}
    session.add_all(itens + [StockMovement(produto_id=numero, tipo=TipoMovimento.VENDA, quantidade=-quantidade, motivo="", **quem) for numero, quantidade in baixa.items()])
    await session.flush()
    return pedido


async def registrar_pedido(session: AsyncSession, contexto: Contexto, dados: PedidoDados) -> tuple[PedidoSaida, bool]:
    """Devolve o pedido e se ele é novo. O mesmo pedido enviado de novo devolve o que já foi registrado, mesmo que o cadastro tenha mudado depois."""
    faltam = [campo for campo, valor in (("cliente", dados.cliente_id), ("endereço", dados.endereco)) if valor is None]
    if dados.tipo is TipoPedido.ENTREGA and faltam:
        raise _recusar(f"Entrega precisa de {' e '.join(faltam)}")
    if dados.endereco is not None and dados.tipo is not TipoPedido.ENTREGA:
        raise _recusar("Endereço é só para pedido de entrega")
    if dados.taxa_de_entrega_centavos and dados.tipo is not TipoPedido.ENTREGA:
        raise _recusar("Taxa de entrega é só para pedido de entrega")
    if dados.mesa is not None and dados.tipo is not TipoPedido.BALCAO:
        raise _recusar("Mesa é só para pedido de balcão")
    # Um pedido por vez em cada loja, da busca do identificador até a gravação: o mesmo pedido enviado duas vezes ao mesmo tempo espera aqui e encontra o primeiro.
    # A trava é a que deixa passar quem só aponta para a loja: com a mais forte, a gravação de um produto e a de um pedido ficariam presas uma à espera da outra.
    await session.exec(select(Store.id).where(Store.id == contexto.loja_id).with_for_update(key_share=True))
    resumo = _resumir(dados)
    pedido = (await session.exec(da_loja(Order, contexto.loja_id).where(Order.identificador == dados.identificador))).first()
    if novo := pedido is None:
        pedido = await _criar(session, contexto, dados, resumo)
    elif pedido.resumo != resumo:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Esse identificador já é de outro pedido")
    saida = (await _montar(session, contexto.loja_id, [pedido]))[0]
    # Grava o pedido novo; no repetido, só solta a trava antes de responder.
    await session.commit()
    return saida, novo
