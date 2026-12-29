"""Regras do cancelamento. A senha do dono é conferida antes, sem nenhuma trava; depois a gravação segura o pedido, o caixa aberto e os produtos, nesta ordem, até o fim."""
from fastapi import HTTPException, status
from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import Contexto, buscar_da_loja, da_loja
from app.models import Order, Pagamento, Perfil, Preparo, User
from app.schemas.pedidos import CancelarDados, PedidoSaida
from app.services.auth import conferir_senha
from app.services.caixa import conflito, devolver, segurar
from app.services.estoque import desfazer_venda
from app.services.fila import dar_passo
from app.services.pedidos import partes_que_valem, ver_pedido


def _proibir(motivo: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=motivo)


def _conferir(pedido: Order, liberado: bool) -> None:
    if pedido.preparo is Preparo.CANCELADO:
        raise conflito("Este pedido já foi cancelado, e nada mudou: o dinheiro e o estoque voltam uma vez só")
    if pedido.pagamento is Pagamento.PAGO and not liberado:
        raise _proibir("Este pedido já foi pago, e não foi cancelado. Peça a senha do dono para cancelar e devolver o dinheiro")


async def _conferir_dono(session: AsyncSession, contexto: Contexto, dados: CancelarDados) -> int:
    """O número do dono que digitou a senha. Ela é conferida contra um cadastro só: com mais de um dono na loja, o e-mail diz qual."""
    donos = da_loja(User, contexto.loja_id).where(User.perfil == Perfil.DONO, User.ativo)
    if dados.email_do_dono:
        donos = donos.where(User.email == dados.email_do_dono.lower())
    emails = (await session.exec(donos.with_only_columns(User.email).limit(2))).all()
    if len(emails) > 1:
        raise _proibir("O pedido não foi cancelado: esta loja tem mais de um dono. Envie também o e-mail do dono que digitou a senha")
    dono = await conferir_senha(session, emails[0], dados.senha_do_dono) if emails else None
    if dono is None:
        # A mesma resposta para a senha errada e para o e-mail que não é de um dono desta loja.
        raise _proibir("O pedido não foi cancelado: a senha não confere com a de um dono desta loja. Confira a senha, e o e-mail se ele foi enviado, e tente de novo")
    return dono.id


async def cancelar(session: AsyncSession, contexto: Contexto, pedido_id: int, dados: CancelarDados) -> PedidoSaida:
    """Cancela o pedido, devolve o que ele recebeu e desfaz a baixa do estoque: ou tudo, ou nada."""
    e_dono, autorizado_por = contexto.usuario.perfil is Perfil.DONO, None
    pedido = await buscar_da_loja(session, Order, pedido_id, contexto.loja_id, "Pedido não encontrado")
    _conferir(pedido, e_dono or bool(dados.senha_do_dono))
    if pedido.pagamento is Pagamento.PAGO and not e_dono:
        autorizado_por = await _conferir_dono(session, contexto, dados)
    pedido = await segurar(session, Order, pedido_id, contexto.loja_id, "Pedido não encontrado")
    # De novo, agora com a trava: até aqui ele pode ter sido pago ou cancelado por outra pessoa.
    _conferir(pedido, e_dono or autorizado_por is not None)
    if pedido.pagamento is Pagamento.PAGO:
        await devolver(session, contexto, (await partes_que_valem(session, contexto.loja_id, pedido.id))[pedido.id], dados.motivo)
    await desfazer_venda(session, contexto, pedido.id, dados.motivo, dados.lanche_feito)
    dar_passo(session, contexto, pedido, Preparo.CANCELADO, motivo=dados.motivo, lanche_feito=dados.lanche_feito, autorizado_por=autorizado_por)
    saida = await ver_pedido(session, contexto.loja_id, pedido_id)
    await session.commit()
    return saida
