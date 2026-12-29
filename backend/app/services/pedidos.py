"""Regras do pedido. O valor é sempre calculado aqui, com o preço do cadastro no instante do registro."""
import hashlib
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import MAIOR_ID, Contexto, buscar_da_loja, da_loja
from app.models import Order, OrderItem, Payment, Product, Store, TipoPedido, User
from app.models.base import agora
from app.schemas.pedidos import PedidoDados, PedidoSaida

# O dia do pedido é o de Brasília, esteja o servidor onde estiver.
BRASILIA = ZoneInfo("America/Sao_Paulo")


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
    return item.preco_centavos * item.unidades


async def partes_que_valem(session: AsyncSession, pedido: Order) -> list[Payment]:
    """As partes do pagamento, na ordem em que foram enviadas. A que foi trocada numa correção fica de fora."""
    return list((await session.exec(da_loja(Payment, pedido.loja_id).where(Payment.pedido_id == pedido.id, Payment.trocado_em.is_(None)).order_by(Payment.id))).all())


async def _montar(session: AsyncSession, pedido: Order) -> PedidoSaida:
    itens = (await session.exec(da_loja(OrderItem, pedido.loja_id).where(OrderItem.pedido_id == pedido.id).order_by(OrderItem.id))).all()
    quem = (await session.exec(da_loja(User, pedido.loja_id).where(User.id == pedido.usuario_id))).one()
    linhas = [item.model_dump() | {"total_centavos": _valor(item)} for item in itens]
    partes = [parte.model_dump() | {"troco_centavos": None if parte.recebido_centavos is None else parte.recebido_centavos - parte.valor_centavos} for parte in await partes_que_valem(session, pedido)]
    return PedidoSaida.model_validate(pedido.model_dump() | {"registrado_por": quem.nome, "itens": linhas, "pagamentos": partes})


async def ver_pedido(session: AsyncSession, loja_id: int, pedido_id: int) -> PedidoSaida:
    return await _montar(session, await buscar_da_loja(session, Order, pedido_id, loja_id, "Pedido não encontrado"))


async def _conferir_itens(session: AsyncSession, loja_id: int, dados: PedidoDados) -> list[OrderItem]:
    """Recusa o que não pode ser vendido e copia do cadastro o nome e o preço de cada item."""
    # Trava os produtos até o fim da gravação, na ordem do número, com a mesma trava de quem altera o cadastro: o preço não muda entre a conta e o registro.
    cabem = sorted({item.produto_id for item in dados.itens if 0 < item.produto_id <= MAIOR_ID})
    travar = da_loja(Product, loja_id).where(Product.id.in_(cabem)).order_by(Product.id).with_for_update(key_share=True)
    produtos = {produto.id: produto for produto in (await session.exec(travar)).all()}
    itens = []
    for posicao, item in enumerate(dados.itens, start=1):
        produto = produtos.get(item.produto_id)
        if produto is None:
            # O produto de outra loja recebe o mesmo 404 de um que não existe.
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"O produto do item {posicao} não foi encontrado")
        if not (produto.ativo and produto.vendavel):
            raise _recusar(f"{produto.nome} não está à venda")
        if not set(item.remocoes) <= set(produto.remocoes):
            # Sem repetir a observação enviada: pode ser um texto pessoal.
            raise _recusar(f"{produto.nome} não tem essa observação pronta")
        itens.append(OrderItem(loja_id=loja_id, nome=produto.nome, preco_centavos=produto.preco_centavos, **item.model_dump()))
    return itens


async def _criar(session: AsyncSession, contexto: Contexto, dados: PedidoDados, resumo: str) -> Order:
    """Só com a loja travada: é a trava que faz o número do dia não se repetir nem pular."""
    itens = await _conferir_itens(session, contexto.loja_id, dados)
    total = sum(_valor(item) for item in itens)
    if total != dados.total_centavos:
        # Solta as travas antes de responder.
        await session.rollback()
        raise TotalDiferente(total)
    # A hora é lida depois das travas: quem esperou na virada da meia-noite entra no dia em que foi registrado.
    instante = agora()
    dia = instante.astimezone(BRASILIA).date()
    ultimo = (await session.exec(da_loja(Order, contexto.loja_id).where(Order.dia == dia).order_by(Order.numero.desc()).limit(1))).first()
    pedido = Order(
        loja_id=contexto.loja_id, usuario_id=contexto.usuario.id, resumo=resumo, dia=dia, numero=ultimo.numero + 1 if ultimo else 1, criado_em=instante,
        **dados.model_dump(exclude={"itens"}),
    )
    session.add(pedido)
    # O pedido ganha o seu número de registro, que os itens guardam.
    await session.flush()
    for item in itens:
        item.pedido_id = pedido.id
    session.add_all(itens)
    await session.flush()
    return pedido


async def registrar_pedido(session: AsyncSession, contexto: Contexto, dados: PedidoDados) -> tuple[PedidoSaida, bool]:
    """Devolve o pedido e se ele é novo. O mesmo pedido enviado de novo devolve o que já foi registrado, mesmo que o cadastro tenha mudado depois."""
    if dados.tipo is TipoPedido.ENTREGA:
        raise _recusar("Entrega precisa de cliente e endereço")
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
    saida = await _montar(session, pedido)
    # Grava o pedido novo; no repetido, só solta a trava antes de responder.
    await session.commit()
    return saida, novo
