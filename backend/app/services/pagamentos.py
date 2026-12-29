"""Regras do pagamento de um pedido. Toda gravação segura primeiro o pedido e depois o caixa aberto, nesta ordem, até o fim."""
from collections import Counter
from collections.abc import Iterable

from fastapi import HTTPException, status
from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import Contexto
from app.models import CashRegister, FormaPagamento, Order, Pagamento, Payment, Preparo
from app.models.base import agora
from app.schemas.caixa import PagamentoDados, ParteDados
from app.schemas.pedidos import PedidoSaida
from app.services.caixa import conflito, segurar, segurar_aberto
from app.services.pedidos import partes_que_valem, ver_pedido


def _recusar(motivo: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=f"O pagamento não foi gravado: {motivo}")


def _reais(centavos: int) -> str:
    return f"R$ {centavos // 100:,}".replace(",", ".") + f",{centavos % 100:02}"


def _conferir(pedido: Order, partes: list[ParteDados]) -> None:
    for parte in partes:
        if parte.recebido_centavos is None:
            continue
        if parte.forma is not FormaPagamento.DINHEIRO:
            raise _recusar("só a parte em dinheiro tem valor recebido. Tire o das outras e envie de novo")
        if parte.recebido_centavos < parte.valor_centavos:
            raise _recusar("o cliente entregou menos que a parte em dinheiro. Confira o valor recebido")
    falta = pedido.total_centavos - sum(parte.valor_centavos for parte in partes)
    if falta:
        raise _recusar(f"{'falta' if falta > 0 else 'sobra'} {_reais(abs(falta))} para o total de {_reais(pedido.total_centavos)}. Acerte as partes e envie de novo")


def _contar(partes: Iterable[Payment | ParteDados]) -> Counter[tuple[str, int, int | None]]:
    """Para comparar dois pagamentos: as mesmas partes em outra ordem são o mesmo pagamento."""
    return Counter((parte.forma, parte.valor_centavos, parte.recebido_centavos) for parte in partes)


def _gravar(session: AsyncSession, contexto: Contexto, pedido: Order, caixa: CashRegister, partes: list[ParteDados]) -> None:
    session.add_all([Payment(loja_id=contexto.loja_id, pedido_id=pedido.id, caixa_id=caixa.id, usuario_id=contexto.usuario.id, **parte.model_dump()) for parte in partes])


async def receber(session: AsyncSession, contexto: Contexto, pedido_id: int, dados: PagamentoDados) -> tuple[PedidoSaida, bool]:
    """Devolve o pedido e se foi pago agora. O mesmo pagamento enviado de novo devolve o que já foi registrado, mesmo com o caixa já fechado."""
    pedido = await segurar(session, Order, pedido_id, contexto.loja_id, "Pedido não encontrado")
    if novo := pedido.pagamento is Pagamento.A_RECEBER:
        if pedido.preparo is Preparo.CANCELADO:
            raise conflito("Este pedido foi cancelado, e o pagamento não foi gravado. Se o cliente já entregou o dinheiro, devolva, e registre um pedido novo se ele ainda quiser")
        _conferir(pedido, dados.partes)
        caixa = await segurar_aberto(session, contexto.loja_id)
        if caixa is None:
            raise conflito("O caixa está fechado, e o pagamento não foi gravado. Abra o caixa e receba de novo")
        _gravar(session, contexto, pedido, caixa, dados.partes)
        pedido.pagamento = Pagamento.PAGO
    elif _contar((await partes_que_valem(session, contexto.loja_id, pedido.id))[pedido.id]) != _contar(dados.partes):
        if pedido.preparo is Preparo.CANCELADO:
            raise conflito("Este pedido foi cancelado, e nada mudou: o que ele tinha recebido já voltou ao cliente, na forma em que estava")
        raise conflito("Este pedido já foi pago de outra forma, e nada mudou. Se a forma está errada, corrija o pagamento")
    saida = await ver_pedido(session, contexto.loja_id, pedido_id)
    await session.commit()
    return saida, novo


async def corrigir(session: AsyncSession, contexto: Contexto, pedido_id: int, dados: PagamentoDados) -> PedidoSaida:
    """Troca as partes do pagamento enquanto o caixa em que elas entraram está aberto. As anteriores ficam marcadas, e não são apagadas. A correção enviada de novo só devolve o que já está registrado, mesmo com o caixa já fechado."""
    pedido = await segurar(session, Order, pedido_id, contexto.loja_id, "Pedido não encontrado")
    if pedido.preparo is Preparo.CANCELADO:
        raise conflito("Este pedido foi cancelado, e o pagamento dele não muda mais. O que foi recebido já voltou ao cliente na forma em que estava")
    if pedido.pagamento is not Pagamento.PAGO:
        raise conflito("Este pedido ainda não foi pago, e não há o que corrigir. Receba o pagamento")
    anteriores = (await partes_que_valem(session, contexto.loja_id, pedido.id))[pedido.id]
    # O registro guarda só trocas de verdade.
    if _contar(anteriores) != _contar(dados.partes):
        caixa = await segurar_aberto(session, contexto.loja_id)
        if caixa is None or any(parte.caixa_id != caixa.id for parte in anteriores):
            raise conflito("O caixa em que este pedido entrou já fechou, e o pagamento continua como estava. Avise o dono da diferença")
        _conferir(pedido, dados.partes)
        instante = agora()
        for parte in anteriores:
            parte.trocado_por, parte.trocado_em = contexto.usuario.id, instante
        _gravar(session, contexto, pedido, caixa, dados.partes)
    saida = await ver_pedido(session, contexto.loja_id, pedido_id)
    await session.commit()
    return saida
