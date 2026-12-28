"""Regras do pedido. O valor é sempre calculado aqui, com o preço do cadastro no instante do registro."""
from fastapi import HTTPException, status
from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import MAIOR_ID, Contexto, buscar_da_loja, da_loja
from app.models import Order, OrderItem, Product, TipoPedido, User
from app.schemas.pedidos import PedidoDados, PedidoSaida


class TotalDiferente(Exception):
    """O total que a tela mostrou não é o do cadastro. Leva o certo, para o atendente avisar o cliente."""

    def __init__(self, total_centavos: int) -> None:
        super().__init__("O total enviado é diferente do calculado")
        self.total_centavos = total_centavos


def _recusar(motivo: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=motivo)


def _valor(item: OrderItem) -> int:
    return item.preco_centavos * item.unidades


async def _montar(session: AsyncSession, pedido: Order) -> PedidoSaida:
    itens = (await session.exec(da_loja(OrderItem, pedido.loja_id).where(OrderItem.pedido_id == pedido.id).order_by(OrderItem.id))).all()
    quem = (await session.exec(da_loja(User, pedido.loja_id).where(User.id == pedido.usuario_id))).one()
    linhas = [item.model_dump() | {"total_centavos": _valor(item)} for item in itens]
    return PedidoSaida.model_validate(pedido.model_dump() | {"registrado_por": quem.nome, "itens": linhas})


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


async def registrar_pedido(session: AsyncSession, contexto: Contexto, dados: PedidoDados) -> PedidoSaida:
    if dados.tipo is TipoPedido.ENTREGA:
        raise _recusar("Entrega precisa de cliente e endereço")
    itens = await _conferir_itens(session, contexto.loja_id, dados)
    total = sum(_valor(item) for item in itens)
    if total != dados.total_centavos:
        # Solta as travas antes de responder.
        await session.rollback()
        raise TotalDiferente(total)
    pedido = Order(loja_id=contexto.loja_id, usuario_id=contexto.usuario.id, **dados.model_dump(exclude={"itens"}))
    session.add(pedido)
    # O pedido ganha o seu número de registro, que os itens guardam.
    await session.flush()
    for item in itens:
        item.pedido_id = pedido.id
    session.add_all(itens)
    await session.flush()
    saida = await _montar(session, pedido)
    await session.commit()
    return saida
