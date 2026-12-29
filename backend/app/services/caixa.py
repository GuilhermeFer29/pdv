"""Regras do caixa. Quem recebe, corrige, devolve, move dinheiro ou fecha segura o caixa aberto até gravar: cada valor entra na conta do fechamento ou é recusado, nunca fica de fora em silêncio."""
from collections import Counter
from uuid import uuid4

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlmodel import SQLModel, select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import Contexto, buscar_da_loja, da_loja
from app.models import CashMovement, CashRegister, FormaPagamento, Order, Pagamento, Payment, Preparo, TipoMovimentoCaixa, User
from app.models.base import agora
from app.schemas.caixa import AbrirDados, CaixaSaida, FecharDados, FechamentoSaida, MovimentoDeCaixaDados, MovimentoDeCaixaSaida

FECHAMENTOS_NA_LISTA = 30


def conflito(motivo: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=motivo)


async def segurar[Modelo: SQLModel](session: AsyncSession, modelo: type[Modelo], registro_id: int, loja_id: int, nao_achou: str) -> Modelo:
    """Um registro da loja, preso até o fim da gravação e lido depois da trava: quem chega junto encontra o que o primeiro deixou."""
    registro = await buscar_da_loja(session, modelo, registro_id, loja_id, nao_achou)
    await session.refresh(registro, with_for_update={"key_share": True})
    return registro


async def segurar_aberto(session: AsyncSession, loja_id: int) -> CashRegister | None:
    """O caixa aberto da loja, preso até o fim da gravação. Quem também mexe no pedido segura primeiro o pedido e só depois o caixa: assim ninguém fica preso à espera do outro."""
    # Quem esperou um fechamento acabar não encontra mais o caixa aberto.
    aberto = da_loja(CashRegister, loja_id).where(CashRegister.fechado_em.is_(None)).with_for_update(key_share=True)
    return (await session.exec(aberto)).first()


async def _montar[Saida: CaixaSaida](session: AsyncSession, loja_id: int, formato: type[Saida], *caixas: CashRegister) -> list[Saida]:
    """Troca o número de quem abriu e de quem fechou pelo nome."""
    numeros = {numero for caixa in caixas for numero in (caixa.aberto_por, caixa.fechado_por)}
    nomes = {pessoa.id: pessoa.nome for pessoa in (await session.exec(da_loja(User, loja_id).where(User.id.in_(numeros)))).all()}
    return [formato.model_validate(caixa.model_dump() | {"aberto_por": nomes[caixa.aberto_por], "fechado_por": nomes.get(caixa.fechado_por)}) for caixa in caixas]


async def ver_aberto(session: AsyncSession, loja_id: int) -> CaixaSaida | None:
    caixas = (await session.exec(da_loja(CashRegister, loja_id).where(CashRegister.fechado_em.is_(None)))).all()
    return next(iter(await _montar(session, loja_id, CaixaSaida, *caixas)), None)


async def abrir(session: AsyncSession, contexto: Contexto, dados: AbrirDados) -> CaixaSaida:
    caixa = CashRegister(loja_id=contexto.loja_id, fundo_centavos=dados.fundo_centavos, aberto_por=contexto.usuario.id)
    session.add(caixa)
    try:
        await session.commit()
    except IntegrityError:
        # O banco só aceita um caixa aberto por loja.
        await session.rollback()
        raise conflito("O caixa já está aberto, e nada mudou. Continue nele, ou feche antes de abrir outro") from None
    return (await _montar(session, contexto.loja_id, CaixaSaida, caixa))[0]


async def _somar(session: AsyncSession, caixa: CashRegister) -> Counter[str]:
    """O total recebido e o devolvido (`devolvido_pix`) em cada forma de pagamento, as sangrias e os suprimentos deste caixa. A parte trocada numa correção não conta."""
    partes = da_loja(Payment, caixa.loja_id).where(Payment.caixa_id == caixa.id, Payment.trocado_em.is_(None)).subquery()
    movimentos = da_loja(CashMovement, caixa.loja_id).where(CashMovement.caixa_id == caixa.id).subquery()
    totais: Counter[str] = Counter()
    # Só a devolução tem forma: a sangria e o suprimento são sempre em dinheiro.
    for prefixo, nome, valor in (("", partes.c.forma, partes.c.valor_centavos), ("", movimentos.c.tipo, movimentos.c.valor_centavos), ("devolvido_", movimentos.c.forma, movimentos.c.valor_centavos)):
        somas = select(nome, func.sum(valor)).where(nome.is_not(None)).group_by(nome)
        totais.update({f"{prefixo}{chave}": int(soma) for chave, soma in (await session.exec(somas)).all()})
    return totais


def _na_gaveta(caixa: CashRegister, totais: Counter[str]) -> int:
    entrou = caixa.fundo_centavos + totais[FormaPagamento.DINHEIRO] + totais[TipoMovimentoCaixa.SUPRIMENTO]
    return entrou - totais[TipoMovimentoCaixa.SANGRIA] - totais[f"devolvido_{FormaPagamento.DINHEIRO}"]


async def movimentar(session: AsyncSession, contexto: Contexto, dados: MovimentoDeCaixaDados) -> tuple[MovimentoDeCaixaSaida, bool]:
    """Devolve o movimento e se ele é novo. O mesmo movimento enviado de novo devolve o que já foi registrado, mesmo com o caixa já fechado."""
    # Procurado só depois da trava: o mesmo movimento enviado duas vezes ao mesmo tempo espera aqui e encontra o primeiro.
    caixa = await segurar_aberto(session, contexto.loja_id)
    movimento = (await session.exec(da_loja(CashMovement, contexto.loja_id).where(CashMovement.identificador == dados.identificador))).first()
    if novo := movimento is None:
        if caixa is None:
            raise conflito("O caixa está fechado, e nada foi gravado. Abra o caixa e lance de novo")
        if dados.tipo is TipoMovimentoCaixa.SANGRIA and dados.valor_centavos > _na_gaveta(caixa, await _somar(session, caixa)):
            # Sem dizer quanto há: quem fecha conta antes de ver.
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="A sangria não foi gravada: não há esse dinheiro na gaveta. Confira o valor e lance de novo")
        movimento = CashMovement(loja_id=contexto.loja_id, caixa_id=caixa.id, usuario_id=contexto.usuario.id, **dados.model_dump())
        session.add(movimento)
    elif (movimento.tipo, movimento.valor_centavos, movimento.motivo) != (dados.tipo, dados.valor_centavos, dados.motivo):
        raise conflito("O primeiro envio deste lançamento já está gravado, e este, com outro conteúdo, não entrou. Se faltar algum valor, faça um lançamento novo")
    await session.commit()
    quem = (await session.exec(da_loja(User, contexto.loja_id).where(User.id == movimento.usuario_id))).one()
    return MovimentoDeCaixaSaida.model_validate(movimento.model_dump() | {"registrado_por": quem.nome}), novo


async def devolver(session: AsyncSession, contexto: Contexto, partes: list[Payment], motivo: str) -> None:
    """Tira do caixa aberto agora o que um pedido recebeu, cada parte na forma em que entrou. O pagamento e o caixa dele ficam como estavam. Quem chama já segura o pedido, e é quem grava."""
    caixa = await segurar_aberto(session, contexto.loja_id)
    if caixa is None:
        raise conflito("O caixa está fechado, e o pedido não foi cancelado: o dinheiro do cliente sai do caixa aberto. Abra o caixa e cancele de novo")
    em_dinheiro = sum(parte.valor_centavos for parte in partes if parte.forma is FormaPagamento.DINHEIRO)
    # A conta da gaveta pode estar negativa, por uma correção depois da sangria: nem assim ela impede de devolver um Pix.
    if em_dinheiro > max(_na_gaveta(caixa, await _somar(session, caixa)), 0):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="O pedido não foi cancelado: não há na gaveta o dinheiro para devolver ao cliente. Lance um suprimento e cancele de novo")
    quem = {"loja_id": contexto.loja_id, "caixa_id": caixa.id, "usuario_id": contexto.usuario.id}
    session.add_all([CashMovement(identificador=uuid4(), tipo=TipoMovimentoCaixa.DEVOLUCAO, forma=parte.forma, valor_centavos=parte.valor_centavos, pedido_id=parte.pedido_id, motivo=motivo, **quem) for parte in partes])


async def fechar(session: AsyncSession, contexto: Contexto, dados: FecharDados) -> FechamentoSaida:
    """Guarda na linha do caixa a conta inteira, como está agora. Daqui em diante ela não muda mais: o mesmo fechamento enviado de novo só devolve o que foi guardado."""
    caixa = await segurar(session, CashRegister, dados.caixa_id, contexto.loja_id, "Caixa não encontrado")
    if caixa.fechado_em is None:
        totais = await _somar(session, caixa)
        a_receber = da_loja(Order, contexto.loja_id).where(Order.pagamento == Pagamento.A_RECEBER, Order.preparo != Preparo.CANCELADO).subquery()
        esperado = _na_gaveta(caixa, totais)
        caixa.sqlmodel_update({f"{total}_centavos": totais[total] for forma in FormaPagamento for total in (forma, f"devolvido_{forma}")} | {
            "sangrias_centavos": totais[TipoMovimentoCaixa.SANGRIA], "suprimentos_centavos": totais[TipoMovimentoCaixa.SUPRIMENTO],
            "contado_centavos": dados.contado_centavos, "esperado_centavos": esperado, "diferenca_centavos": dados.contado_centavos - esperado,
            "pedidos_a_receber": (await session.exec(select(func.count()).select_from(a_receber))).one(),
            "fechado_por": contexto.usuario.id, "fechado_em": agora(),
        })
    elif caixa.contado_centavos != dados.contado_centavos:
        raise conflito("Este caixa já foi fechado com outro valor contado, e nada mudou. O dono vê o resultado na lista de fechamentos")
    await session.commit()
    return (await _montar(session, contexto.loja_id, FechamentoSaida, caixa))[0]


async def listar_fechamentos(session: AsyncSession, loja_id: int) -> list[FechamentoSaida]:
    # Um caixa só abre depois que o anterior fecha: a ordem do número é a ordem dos fechamentos.
    fechados = da_loja(CashRegister, loja_id).where(CashRegister.fechado_em.is_not(None)).order_by(CashRegister.id.desc()).limit(FECHAMENTOS_NA_LISTA)
    return await _montar(session, loja_id, FechamentoSaida, *(await session.exec(fechados)).all())
