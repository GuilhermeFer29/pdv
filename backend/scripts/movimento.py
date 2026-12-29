"""O mês de movimento da loja de demonstração, inventado com semente fixa e com as datas contadas de agora para trás.
É gravado direto, porque as regras do sistema só registram a hora de agora. Quem fecha o caixa de cada dia é a regra de verdade, e o teste confere o resto pelo relatório."""
from collections import Counter
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from random import Random
from uuid import uuid4

from sqlmodel import SQLModel, select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import Contexto, da_loja
from app.models import CashMovement, CashRegister, FormaPagamento, Order, OrderItem, OrderStep, Pagamento, Payment, Perfil, Preparo, StockMovement, TipoMovimento, TipoMovimentoCaixa, TipoPedido, Unidade, User
from app.models.base import agora
from app.schemas.caixa import FecharDados, ParteDados
from app.schemas.clientes import ClienteSaida
from app.schemas.pedidos import PedidoDados
from app.schemas.produtos import ProdutoDoDono
from app.services.caixa import fechar
from app.services.clientes import buscar_clientes
from app.services.estoque import UMA_UNIDADE, somar_livro
from app.services.pedidos import BRASILIA
from app.services.produtos import listar_produtos

SEMENTE, DIAS = 48, 30
# Os pedidos de cada hora num dia comum, das 10h às 22h, e o quanto cada dia da semana muda isso, de segunda a domingo.
RITMO = dict(zip(range(10, 22), (3, 7, 14, 11, 5, 3, 4, 5, 9, 14, 13, 8), strict=True))
DA_SEMANA = (0.7, 0.75, 0.8, 0.9, 1.2, 1.4, 1.25)
ABRE, FECHA, FUNDO = time(9, 45), time(22, 40), 15_000
# Há quantos minutos entrou cada pedido da fila: dois já estão prontos, dois passaram dos quinze minutos e três estão em preparo. O que entrou há mais de ENTREGUE_EM minutos já saiu.
FILA, PRONTO_EM, ENTREGUE_EM = (27, 22, 21, 17, 12, 7, 3), 22, 30
# O que sai mais, com o peso de cada um no sorteio. O que não está aqui sai pouco.
PESOS = {"X-bacon": 24, "X-salada": 22, "X-tudo": 15, "Cachorro-quente": 13, "X-frango": 10, "Batata frita": 10, "Misto quente": 7, "Pastel de queijo": 7, "Açaí na tigela": 6, "Refrigerante lata": 30, "Refrigerante 2 litros": 9, "Suco de laranja": 8, "Água mineral": 8}
FORMAS = {FormaPagamento.PIX: 44, FormaPagamento.DEBITO: 21, FormaPagamento.CREDITO: 20, FormaPagamento.DINHEIRO: 15}
TIPOS = {TipoPedido.BALCAO: 55, TipoPedido.RETIRADA: 18, TipoPedido.ENTREGA: 27}
TAXAS = {"Centro": 500, "Jardim das Frutas": 600, "Vila do Pomar": 800}
NOMES = ("Rosa", "Tadeu", "Lívia", "Bento", "Nina", "Caio", "Dalva", "Otávio", "Íris", "Davi")
DESTINOS = {Preparo.ENTREGUE: 975, Preparo.CANCELADO: 25}
CANCELAMENTOS = ("Cliente desistiu", "Pedido lançado duas vezes", "Pedido saiu errado", "Demorou demais")
PERDAS = ("Venceu", "Caiu no chão", "Embalagem estragada")
DIFERENCAS = {0: 70, -500: 6, -200: 8, 100: 6, 200: 6, 1000: 4}
CONTAGEM_DE_HOJE = {"Água mineral": 8 * UMA_UNIDADE, "Suco de laranja": 0}


def _sortear[Coisa](sorteio: Random, pesos: dict[Coisa, int]) -> Coisa:
    return sorteio.choices(list(pesos), list(pesos.values()))[0]


def _inventar_pedido(sorteio: Random, a_venda: list[ProdutoDoDono], clientes: list[ClienteSaida]) -> PedidoDados:
    """Um pedido como a tela mandaria, com os preços de agora."""
    comidas, bebidas = ([produto for produto in a_venda if produto.controla_estoque is controla] for controla in (False, True))
    escolhidos = sorteio.choices(comidas, [PESOS.get(produto.nome, 3) for produto in comidas], k=_sortear(sorteio, {1: 70, 2: 25, 3: 5}))
    if bebidas and sorteio.random() < 0.65:
        escolhidos += sorteio.choices(bebidas, [PESOS.get(produto.nome, 3) for produto in bebidas])
    itens, total = [], 0
    for produto in {produto.id: produto for produto in escolhidos}.values():
        unidades, adicionais = _sortear(sorteio, {1: 80, 2: 17, 3: 3}), [adicional for adicional in produto.adicionais if sorteio.random() < 0.12]
        itens.append({"produto_id": produto.id, "unidades": unidades, "adicionais": [adicional.nome for adicional in adicionais], "remocoes": [remocao for remocao in produto.remocoes if sorteio.random() < 0.1]})
        total += (produto.preco_centavos + sum(adicional.preco_centavos for adicional in adicionais)) * unidades
    tipo = _sortear(sorteio, TIPOS)
    para_quem: dict[str, object] = {"nome": sorteio.choice(NOMES if tipo is TipoPedido.RETIRADA else ("", *NOMES))}
    if tipo is TipoPedido.BALCAO:
        para_quem["mesa"] = sorteio.choice((None, None, *"12345678"))
    if tipo is TipoPedido.ENTREGA:
        cliente = sorteio.choice(clientes)
        endereco = sorteio.choice(cliente.enderecos)
        taxa = TAXAS[endereco.bairro]
        para_quem, total = {"nome": cliente.nome, "cliente_id": cliente.id, "endereco": endereco.model_dump(), "taxa_de_entrega_centavos": taxa}, total + taxa
    return PedidoDados.model_validate({"identificador": uuid4(), "tipo": tipo, "itens": itens, "total_centavos": total, **para_quem})


def _dividir(sorteio: Random, total: int) -> list[ParteDados]:
    """Como o cliente paga: quase sempre de um jeito só. Em dinheiro, entrega notas de dez."""
    no_pix = total // 2 if sorteio.random() < 0.04 else 0
    partes = [(_sortear(sorteio, FORMAS), total - no_pix), (FormaPagamento.PIX, no_pix)]
    return [ParteDados(forma=forma, valor_centavos=valor, recebido_centavos=-(-valor // 1000) * 1000 if forma is FormaPagamento.DINHEIRO else None) for forma, valor in partes if valor]


@dataclass
class Livro:
    """O que se sabe da loja enquanto os dias são inventados, na ordem em que aconteceram."""

    loja_id: int
    pessoas: dict[Perfil, Contexto]
    cardapio: list[ProdutoDoDono]
    clientes: list[ClienteSaida]
    saldos: Counter[int]
    sorteio: Random = field(default_factory=lambda: Random(SEMENTE))
    numeros: Counter[date] = field(default_factory=Counter)
    # O dinheiro que há na gaveta do caixa do dia.
    gaveta: int = 0

    def quem(self, perfil: Perfil) -> dict[str, int]:
        return {"loja_id": self.loja_id, "usuario_id": self.pessoas[perfil].usuario.id}

    def a_venda(self) -> list[ProdutoDoDono]:
        """Sem as bebidas que estão acabando: o saldo nunca fica negativo."""
        return [produto for produto in self.cardapio if produto.vendavel and not (produto.controla_estoque and self.saldos[produto.id] <= produto.estoque_minimo)]

    def mover(self, produto_id: int, tipo: TipoMovimento, quantidade: int, quando: datetime, motivo: str = "") -> StockMovement:
        self.saldos[produto_id] += quantidade
        return StockMovement(**self.quem(Perfil.ATENDENTE), produto_id=produto_id, tipo=tipo, quantidade=quantidade, motivo=motivo, criado_em=quando)


def _cuidar_do_estoque(livro: Livro, quando: datetime, hoje: bool) -> list[StockMovement]:
    """O que se faz antes de abrir: conta os ingredientes toda segunda, repõe o que está baixo e joga fora o que estragou."""
    linhas = []
    for produto in (produto for produto in livro.cardapio if produto.controla_estoque):
        minimo = produto.estoque_minimo
        if not produto.vendavel and quando.weekday() == 0:
            linhas.append(livro.mover(produto.id, TipoMovimento.CONTAGEM, minimo // 2 - livro.saldos[produto.id], quando, "Contagem da semana"))
        if livro.saldos[produto.id] < 8 * minimo:
            linhas.append(livro.mover(produto.id, TipoMovimento.ENTRADA, 10 * minimo, quando, "Compra"))
        if livro.sorteio.random() < 0.06:
            linhas.append(livro.mover(produto.id, TipoMovimento.PERDA, -livro.sorteio.randint(1, 3) * (UMA_UNIDADE if produto.unidade is Unidade.UN else 100), quando, livro.sorteio.choice(PERDAS)))
        if hoje and produto.nome in CONTAGEM_DE_HOJE:
            linhas.append(livro.mover(produto.id, TipoMovimento.CONTAGEM, CONTAGEM_DE_HOJE[produto.nome] - livro.saldos[produto.id], quando, "Contagem da manhã"))
    return linhas


def _cancelar(livro: Livro, partes: list[Payment], vendas: list[StockMovement], quando: datetime) -> list[SQLModel]:
    """O que o cancelamento de verdade escreve: o passo, o dinheiro que volta e a bebida, que volta ou se perde."""
    motivo, lanche_feito, perfil = livro.sorteio.choice(CANCELAMENTOS), livro.sorteio.random() < 0.4, livro.sorteio.choice((Perfil.DONO, Perfil.ATENDENTE, Perfil.ATENDENTE))
    # O pago, quando quem cancela é o atendente, pediu a senha do dono.
    quem, autorizado_por = livro.quem(perfil), livro.pessoas[Perfil.DONO].usuario.id if partes and perfil is Perfil.ATENDENTE else None
    linhas: list[SQLModel] = [OrderStep(**quem, preparo=Preparo.CANCELADO, criado_em=quando, motivo=motivo, lanche_feito=lanche_feito, autorizado_por=autorizado_por)]
    linhas += [CashMovement(**quem, caixa_id=parte.caixa_id, identificador=uuid4(), tipo=TipoMovimentoCaixa.DEVOLUCAO, forma=parte.forma, valor_centavos=parte.valor_centavos, motivo=motivo, criado_em=quando) for parte in partes]
    livro.gaveta -= sum(parte.valor_centavos for parte in partes if parte.forma is FormaPagamento.DINHEIRO)
    for venda in vendas:
        linhas.append(livro.mover(venda.produto_id, TipoMovimento.CANCELAMENTO, -venda.quantidade, quando, motivo))
        if lanche_feito:
            linhas.append(livro.mover(venda.produto_id, TipoMovimento.PERDA, venda.quantidade, quando, motivo))
    return linhas


def _escrever_pedido(livro: Livro, caixa_id: int, entrou: datetime, preparo: Preparo) -> tuple[Order, list[SQLModel]]:
    """O pedido, e as linhas das outras tabelas que apontam para ele. No balcão paga-se na hora; os outros, quando recebem."""
    sorteio, atendente, produtos = livro.sorteio, livro.quem(Perfil.ATENDENTE), {produto.id: produto for produto in livro.cardapio}
    dados = _inventar_pedido(sorteio, livro.a_venda(), livro.clientes)
    ficou_pronto, saiu = entrou + timedelta(minutes=sorteio.uniform(6, 20)), entrou + timedelta(minutes=sorteio.uniform(21, 28))
    na_hora = dados.tipo is TipoPedido.BALCAO
    partes = [Payment(**atendente, caixa_id=caixa_id, criado_em=entrou + timedelta(minutes=1) if na_hora else saiu, **parte.model_dump()) for parte in _dividir(sorteio, dados.total_centavos)] if na_hora or preparo is Preparo.ENTREGUE else []
    livro.gaveta += sum(parte.valor_centavos for parte in partes if parte.forma is FormaPagamento.DINHEIRO)
    livro.numeros[entrou.date()] += 1
    telefone = next((cliente.telefone for cliente in livro.clientes if cliente.id == dados.cliente_id), None)
    pedido = Order(**atendente, resumo="demonstração", dia=entrou.date(), numero=livro.numeros[entrou.date()], telefone=telefone, preparo=preparo, pagamento=Pagamento.PAGO if partes else Pagamento.A_RECEBER, criado_em=entrou, **dados.model_dump(exclude={"itens"}))
    linhas: list[SQLModel] = [*partes]
    for item in dados.itens:
        produto = produtos[item.produto_id]
        adicionais = [{"nome": adicional.nome, "preco_centavos": adicional.preco_centavos} for adicional in produto.adicionais if adicional.nome in item.adicionais]
        linhas.append(OrderItem(loja_id=livro.loja_id, nome=produto.nome, preco_centavos=produto.preco_centavos, custo_centavos=produto.custo_centavos, adicionais=adicionais, **item.model_dump(exclude={"adicionais"})))
    vendas = [livro.mover(item.produto_id, TipoMovimento.VENDA, -item.unidades * UMA_UNIDADE, entrou) for item in dados.itens if produtos[item.produto_id].controla_estoque]
    if preparo is Preparo.CANCELADO:
        return pedido, linhas + vendas + _cancelar(livro, partes, vendas, entrou + timedelta(minutes=5))
    if preparo is not Preparo.NA_FILA:
        linhas.append(OrderStep(**livro.quem(Perfil.COZINHA), preparo=Preparo.PRONTO, criado_em=ficou_pronto))
    if preparo is Preparo.ENTREGUE:
        linhas.append(OrderStep(**atendente, preparo=Preparo.ENTREGUE, criado_em=saiu))
    return pedido, linhas + vendas


async def _inventar_dia(session: AsyncSession, livro: Livro, abriu: datetime, entradas: list[tuple[datetime, Preparo]], fechou: datetime | None) -> None:
    """Um dia inteiro, do caixa aberto ao fechado. O de hoje, sem hora de fechar, fica aberto."""
    atendente, livro.gaveta = livro.pessoas[Perfil.ATENDENTE], FUNDO
    caixa = CashRegister(loja_id=livro.loja_id, fundo_centavos=FUNDO, aberto_por=atendente.usuario.id, aberto_em=abriu)
    session.add_all([caixa, *_cuidar_do_estoque(livro, abriu, hoje=fechou is None)])
    await session.flush()
    pedidos = [_escrever_pedido(livro, caixa.id, entrou, preparo) for entrou, preparo in entradas]
    session.add_all([pedido for pedido, _ in pedidos])
    await session.flush()
    for pedido, linhas in pedidos:
        for linha in linhas:
            linha.pedido_id = pedido.id
        session.add_all(linhas)
    if fechou is None:
        return
    # No fim do dia, o que passa do fundo vai para o cofre, em notas de cinquenta.
    para_o_cofre = max(livro.gaveta - FUNDO, 0) // 5000 * 5000
    if para_o_cofre:
        session.add(CashMovement(**livro.quem(Perfil.ATENDENTE), caixa_id=caixa.id, identificador=uuid4(), tipo=TipoMovimentoCaixa.SANGRIA, valor_centavos=para_o_cofre, motivo="Levado para o cofre", criado_em=fechou - timedelta(minutes=5)))
    await session.flush()
    await fechar(session, atendente, FecharDados(caixa_id=caixa.id, contado_centavos=livro.gaveta - para_o_cofre + _sortear(livro.sorteio, DIFERENCAS)))
    caixa.fechado_em = fechou


def _sortear_horarios(sorteio: Random, dia: date) -> list[datetime]:
    quantos = {hora: round(ritmo * DA_SEMANA[dia.weekday()] * sorteio.uniform(0.85, 1.15)) for hora, ritmo in RITMO.items()}
    return sorted(datetime.combine(dia, time(hora), BRASILIA) + timedelta(minutes=sorteio.uniform(0, 60)) for hora, pedidos in quantos.items() for _ in range(pedidos))


async def inventar_mes(session: AsyncSession, dono: Contexto) -> None:
    """Os dias de antes, inteiros, e o de hoje até agora: o que já passou da hora de sair foi entregue, e o resto está na fila."""
    instante, loja_id = agora().astimezone(BRASILIA), dono.loja_id
    # As contagens que vieram com o catálogo ficam antes de tudo.
    for contagem in (await session.exec(da_loja(StockMovement, loja_id))).all():
        contagem.criado_em = datetime.combine(instante.date() - timedelta(days=DIAS), time(8), BRASILIA)
    pessoas = {pessoa.perfil: Contexto(usuario=pessoa, loja_id=loja_id) for pessoa in (await session.exec(da_loja(User, loja_id))).all()}
    livro = Livro(loja_id, pessoas, await listar_produtos(session, dono), await buscar_clientes(session, loja_id, ""), Counter(await somar_livro(session, loja_id)))
    for atras in range(DIAS, 0, -1):
        dia = instante.date() - timedelta(days=atras)
        entradas = [(entrou, _sortear(livro.sorteio, DESTINOS)) for entrou in _sortear_horarios(livro.sorteio, dia)]
        await _inventar_dia(session, livro, datetime.combine(dia, ABRE, BRASILIA), entradas, datetime.combine(dia, FECHA, BRASILIA))
    # Aberta fora do horário, de madrugada, a loja acabou de abrir: a fila existe a qualquer hora.
    abriu = min(datetime.combine(instante.date(), ABRE, BRASILIA), instante - timedelta(minutes=50))
    ja_sairam = [(entrou, _sortear(livro.sorteio, DESTINOS)) for entrou in _sortear_horarios(livro.sorteio, instante.date()) if entrou < instante - timedelta(minutes=ENTREGUE_EM)]
    na_fila = [(instante - timedelta(minutes=minutos), Preparo.PRONTO if minutos >= PRONTO_EM else Preparo.NA_FILA) for minutos in FILA]
    await _inventar_dia(session, livro, abriu, ja_sairam + na_fila, None)
