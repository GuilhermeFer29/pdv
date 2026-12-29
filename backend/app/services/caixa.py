"""Regras do caixa. Quem recebe, corrige, move dinheiro ou fecha segura o caixa aberto até gravar: cada valor entra na conta do fechamento ou é recusado, nunca fica de fora em silêncio."""
from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import Contexto, da_loja
from app.models import CashMovement, CashRegister, FormaPagamento, Order, Pagamento, Payment, TipoMovimentoCaixa, User
from app.models.base import agora
from app.schemas.caixa import AbrirDados, CaixaSaida, FecharDados, FechamentoSaida, MovimentoDeCaixaDados, MovimentoDeCaixaSaida

FECHAMENTOS_NA_LISTA = 30


def conflito(motivo: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=motivo)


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


async def _somar(session: AsyncSession, caixa: CashRegister) -> dict[str, int]:
    """O total de cada forma de pagamento, das sangrias e dos suprimentos deste caixa. A parte trocada numa correção não conta."""
    partes = da_loja(Payment, caixa.loja_id).where(Payment.caixa_id == caixa.id, Payment.trocado_em.is_(None)).subquery()
    movimentos = da_loja(CashMovement, caixa.loja_id).where(CashMovement.caixa_id == caixa.id).subquery()
    totais: dict[str, int] = dict.fromkeys([*FormaPagamento, *TipoMovimentoCaixa], 0)
    for nome, valor in ((partes.c.forma, partes.c.valor_centavos), (movimentos.c.tipo, movimentos.c.valor_centavos)):
        totais |= {chave: int(soma) for chave, soma in (await session.exec(select(nome, func.sum(valor)).group_by(nome))).all()}
    return totais


def _na_gaveta(caixa: CashRegister, totais: dict[str, int]) -> int:
    return caixa.fundo_centavos + totais[FormaPagamento.DINHEIRO] + totais[TipoMovimentoCaixa.SUPRIMENTO] - totais[TipoMovimentoCaixa.SANGRIA]


async def movimentar(session: AsyncSession, contexto: Contexto, dados: MovimentoDeCaixaDados) -> MovimentoDeCaixaSaida:
    caixa = await segurar_aberto(session, contexto.loja_id)
    if caixa is None:
        raise conflito("O caixa está fechado, e nada foi gravado. Abra o caixa e lance de novo")
    if dados.tipo is TipoMovimentoCaixa.SANGRIA and dados.valor_centavos > _na_gaveta(caixa, await _somar(session, caixa)):
        # Sem dizer quanto há: quem fecha conta antes de ver.
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="A sangria não foi gravada: não há esse dinheiro na gaveta. Confira o valor e lance de novo")
    movimento = CashMovement(loja_id=contexto.loja_id, caixa_id=caixa.id, usuario_id=contexto.usuario.id, **dados.model_dump())
    session.add(movimento)
    await session.commit()
    return MovimentoDeCaixaSaida.model_validate(movimento.model_dump() | {"registrado_por": contexto.usuario.nome})


async def fechar(session: AsyncSession, contexto: Contexto, dados: FecharDados) -> FechamentoSaida:
    """Guarda na linha do caixa a conta inteira, como está agora. Daqui em diante ela não muda mais."""
    caixa = await segurar_aberto(session, contexto.loja_id)
    if caixa is None:
        raise conflito("O caixa já está fechado. O dono vê o resultado na lista de fechamentos")
    totais = await _somar(session, caixa)
    a_receber = da_loja(Order, contexto.loja_id).where(Order.pagamento == Pagamento.A_RECEBER).subquery()
    esperado = _na_gaveta(caixa, totais)
    caixa.sqlmodel_update({f"{forma}_centavos": totais[forma] for forma in FormaPagamento} | {
        "sangrias_centavos": totais[TipoMovimentoCaixa.SANGRIA], "suprimentos_centavos": totais[TipoMovimentoCaixa.SUPRIMENTO],
        "contado_centavos": dados.contado_centavos, "esperado_centavos": esperado, "diferenca_centavos": dados.contado_centavos - esperado,
        "pedidos_a_receber": (await session.exec(select(func.count()).select_from(a_receber))).one(),
        "fechado_por": contexto.usuario.id, "fechado_em": agora(),
    })
    await session.commit()
    return (await _montar(session, contexto.loja_id, FechamentoSaida, caixa))[0]


async def listar_fechamentos(session: AsyncSession, loja_id: int) -> list[FechamentoSaida]:
    # Um caixa só abre depois que o anterior fecha: a ordem do número é a ordem dos fechamentos.
    fechados = da_loja(CashRegister, loja_id).where(CashRegister.fechado_em.is_not(None)).order_by(CashRegister.id.desc()).limit(FECHAMENTOS_NA_LISTA)
    return await _montar(session, loja_id, FechamentoSaida, *(await session.exec(fechados)).all())
