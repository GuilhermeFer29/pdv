"""Regras da fila e do andamento do pedido. Cada mudança segura o pedido até gravar: duas ao mesmo tempo acontecem uma depois da outra."""
from collections import defaultdict
from datetime import timedelta

from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import Contexto, da_loja
from app.models import Order, OrderItem, OrderStep, Perfil, Preparo
from app.models.base import agora
from app.schemas.fila import FilaDaCozinha, FilaDoBalcao
from app.services.caixa import conflito, segurar
from app.services.loja import ver_loja

# Da fila e do pronto se chega a qualquer outra situação. Destas duas, a nenhuma.
SEM_VOLTA = {Preparo.ENTREGUE: "já foi entregue", Preparo.CANCELADO: "foi cancelado"}


async def listar_fila(session: AsyncSession, contexto: Contexto) -> list[FilaDoBalcao] | list[FilaDaCozinha]:
    """Três consultas, tenha a fila um pedido ou cem: a loja, os pedidos abertos e os itens deles."""
    # Para a cozinha, o dinheiro, o telefone e o endereço nem existem na resposta.
    saida = FilaDaCozinha if contexto.usuario.perfil is Perfil.COZINHA else FilaDoBalcao
    loja = await ver_loja(session, contexto.loja_id)
    abertos = da_loja(Order, loja.id).where(Order.preparo.in_((Preparo.NA_FILA, Preparo.PRONTO)))
    # O atrasado chegou sempre antes do que ainda está no prazo: a ordem de chegada já o põe na frente.
    pedidos = (await session.exec(abertos.order_by((Order.preparo == Preparo.PRONTO).desc(), Order.criado_em, Order.id))).all()
    itens, instante, fila = defaultdict(list), agora(), []
    for item in (await session.exec(da_loja(OrderItem, loja.id).where(OrderItem.pedido_id.in_([pedido.id for pedido in pedidos])).order_by(OrderItem.id))).all():
        itens[item.pedido_id].append(item.model_dump() | {"adicionais": [adicional["nome"] for adicional in item.adicionais]})
    for pedido in pedidos:
        minutos = (instante - pedido.criado_em) // timedelta(minutes=1)
        atrasado = pedido.preparo is Preparo.NA_FILA and minutos >= loja.minutos_atraso
        fila.append(saida.model_validate(pedido.model_dump() | {"minutos": minutos, "atrasado": atrasado, "itens": itens[pedido.id]}))
    return fila


def dar_passo(session: AsyncSession, contexto: Contexto, pedido: Order, destino: Preparo, **do_cancelamento: str | bool | int | None) -> None:
    """Muda a situação e guarda quem mudou e quando. Só com o pedido travado; quem chama é quem grava."""
    pedido.preparo = destino
    session.add(OrderStep(loja_id=contexto.loja_id, pedido_id=pedido.id, preparo=destino, usuario_id=contexto.usuario.id, **do_cancelamento))


async def andar(session: AsyncSession, contexto: Contexto, pedido_id: int, destino: Preparo) -> Order:
    """Leva o pedido até a situação pedida. Se ele já está nela, nada muda."""
    pedido = await segurar(session, Order, pedido_id, contexto.loja_id, "Pedido não encontrado")
    if pedido.preparo is not destino:
        if pedido.preparo in SEM_VOLTA:
            raise conflito(f"Este pedido {SEM_VOLTA[pedido.preparo]}, e nada mudou")
        dar_passo(session, contexto, pedido, destino)
    await session.commit()
    return pedido
