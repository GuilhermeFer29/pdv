"""Regras do estoque. O saldo nunca é guardado nem editado: é sempre a soma do livro de movimentos."""
from collections import Counter, defaultdict
from collections.abc import Collection, Iterable
from dataclasses import dataclass

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import aliased
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession
from sqlmodel.sql.expression import Select

from app.deps import MAIOR_ID, Contexto, buscar_da_loja, da_loja, no_dicionario
from app.models import Addon, Category, Order, Product, RecipeItem, StockMovement, TipoMovimento, TipoProduto, Unidade, User
from app.schemas.estoque import EntradaDados, MovimentoSaida, SaldoSaida
from app.schemas.pedidos import ItemDoPedidoDados

# Quantos movimentos a lista devolve, dos mais recentes para os mais antigos.
MOVIMENTOS_NA_LISTA = 100
# Quantidade é em milésimos: uma unidade inteira.
UMA_UNIDADE = 1000


def categoria_controla(produto: Product, desligadas: Collection[int | None]) -> bool:
    """A parte da categoria, que vale também para o composto. `desligadas` são as categorias da loja que não controlam estoque. Sem categoria, controla."""
    return produto.categoria_id is None or produto.categoria_id not in desligadas


def controla_estoque(produto: Product, desligadas: Collection[int | None]) -> bool:
    """O único lugar que decide se o produto tem estoque próprio: ele é vendido por unidade, e a categoria dele controla estoque."""
    return produto.tipo is TipoProduto.UNIDADE and categoria_controla(produto, desligadas)


def gasto_de_uma_unidade(produto: Product, receita: Iterable[RecipeItem]) -> dict[int, int]:
    """Quanto uma unidade vendida tira de cada produto do estoque. O composto não tem prateleira própria: ele gasta os ingredientes."""
    return {produto.id: UMA_UNIDADE} if produto.tipo is TipoProduto.UNIDADE else {item.ingrediente_id: item.quantidade for item in receita}


def _so_controlados(gasto: dict[int, int], saldos: dict[int, int], produtos: dict[int, Product], desligadas: Collection[int | None]) -> dict[int, int]:
    """Do gasto, o que limita a venda e entra no livro. O que nunca teve movimento, ou é de uma categoria que não controla estoque, vende sem limite e sem linha."""
    return {numero: quantidade for numero, quantidade in gasto.items() if numero in saldos and controla_estoque(produtos[numero], desligadas)}


async def segurar_desligadas(session: AsyncSession, loja_id: int, produtos: Iterable[Product]) -> set[int]:
    """Das categorias destes produtos, as que não controlam estoque. Nenhuma delas é ligada nem desligada até o fim da gravação."""
    # Quem grava trava primeiro os produtos e só depois as categorias, sempre na ordem do número. Quem liga ou desliga trava só a
    # categoria: assim ninguém fica preso à espera do outro. A trava é compartilhada: dois lançamentos na mesma categoria não se esperam.
    numeros = {produto.categoria_id for produto in produtos if produto.categoria_id is not None}
    travar = da_loja(Category, loja_id).where(Category.id.in_(numeros)).order_by(Category.id).with_for_update(read=True)
    categorias = (await session.exec(travar, execution_options={"populate_existing": True})).all()
    return {categoria.id for categoria in categorias if not categoria.controla_estoque}


def _com_desligada(loja_id: int, produto: type[Product]) -> Select[tuple[Product, int | None]]:
    """A consulta das listas: cada produto, pelo nome, e o número da categoria dele quando ela é da loja e não controla estoque."""
    desligada = da_loja(Category, loja_id).where(Category.controla_estoque.is_(False)).subquery()
    return select(produto, desligada.c.id).join(desligada, desligada.c.id == produto.categoria_id, isouter=True).order_by(no_dicionario(produto.nome), produto.id)


def _somas_do_livro(loja_id: int, produtos: Collection[int] | None = None) -> Select[tuple[int, int]]:
    """A consulta do saldo por produto: a soma das linhas do livro, e só das linhas da loja. Produto sem linha não aparece."""
    livro = da_loja(StockMovement, loja_id).subquery()
    somas = select(livro.c.produto_id, func.sum(livro.c.quantidade).label("saldo")).group_by(livro.c.produto_id)
    return somas if produtos is None else somas.where(livro.c.produto_id.in_(produtos))


async def somar_livro(session: AsyncSession, loja_id: int, produtos: Collection[int] | None = None) -> dict[int, int]:
    """O saldo de cada produto que já teve movimento. O que nunca teve fica de fora, que é diferente de ter saldo zero."""
    return {numero: int(soma) for numero, soma in (await session.exec(_somas_do_livro(loja_id, produtos))).all()}


async def listar_com_saldo(session: AsyncSession, loja_id: int) -> tuple[list[Product], dict[int, int], set[int | None]]:
    """Numa consulta só, todos os produtos da loja, pelo nome, o saldo dos que já tiveram movimento e as categorias que não controlam estoque."""
    produto, somas = aliased(Product, da_loja(Product, loja_id).subquery()), _somas_do_livro(loja_id).subquery()
    consulta = _com_desligada(loja_id, produto).add_columns(somas.c.saldo).join(somas, somas.c.produto_id == produto.id, isouter=True)
    linhas = (await session.exec(consulta)).all()
    saldos = {achado.id: int(saldo) for achado, _, saldo in linhas if saldo is not None}
    return [achado for achado, *_ in linhas], saldos, {desligada for _, desligada, _ in linhas}


def calcular_disponivel(produto: Product, gasto: dict[int, int], saldos: dict[int, int], produtos: dict[int, Product], desligadas: Collection[int | None]) -> tuple[int | None, str]:
    """Quantas unidades inteiras do produto ainda dá para vender, e a situação. `gasto` é o de uma unidade vendida."""
    if not categoria_controla(produto, desligadas):
        return None, "ok"
    # Quem não é controlado também não avisa. Sem nenhum controlado, vende sem limite.
    controlados = _so_controlados(gasto, saldos, produtos, desligadas)
    disponivel = min((max(saldos[numero], 0) // quantidade for numero, quantidade in controlados.items()), default=None)
    if disponivel == 0:
        return disponivel, "esgotado"
    return disponivel, "acabando" if any(saldos[numero] <= produtos[numero].estoque_minimo for numero in controlados) else "ok"


def _montar_saldo(produto: Product, saldo: int | None) -> SaldoSaida:
    if saldo is None:
        situacao = "sem_contagem"
    else:
        situacao = "esgotado" if saldo <= 0 else "acabando" if saldo <= produto.estoque_minimo else "ok"
    return SaldoSaida(produto_id=produto.id, nome=produto.nome, categoria_id=produto.categoria_id, unidade=produto.unidade, saldo=saldo or 0, estoque_minimo=produto.estoque_minimo, situacao=situacao)


async def listar_saldos(session: AsyncSession, loja_id: int) -> list[SaldoSaida]:
    """Duas consultas, tenha a loja um produto ou mil: os produtos ativos, de onde saem só os que controlam estoque, e a soma do livro."""
    produto = aliased(Product, da_loja(Product, loja_id).subquery())
    linhas, saldos = (await session.exec(_com_desligada(loja_id, produto).where(produto.ativo))).all(), await somar_livro(session, loja_id)
    return [_montar_saldo(achado, saldos.get(achado.id)) for achado, desligada in linhas if controla_estoque(achado, {desligada})]


async def listar_movimentos(session: AsyncSession, loja_id: int, produto_id: int | None = None) -> list[MovimentoSaida]:
    """Uma consulta a mais que a dos movimentos, seja um ou cem: a dos nomes de quem lançou. O número do pedido vem junto com o movimento."""
    consulta = da_loja(StockMovement, loja_id)
    if produto_id is not None:
        # O produto de outra loja recebe o mesmo 404 de um que não existe.
        produto = await buscar_da_loja(session, Product, produto_id, loja_id, "Produto não encontrado")
        consulta = consulta.where(StockMovement.produto_id == produto.id)
    movimento, pedido = aliased(StockMovement, consulta.order_by(StockMovement.id.desc()).limit(MOVIMENTOS_NA_LISTA).subquery()), aliased(Order, da_loja(Order, loja_id).subquery())
    linhas = (await session.exec(select(movimento, pedido.numero).join(pedido, pedido.id == movimento.pedido_id, isouter=True).order_by(movimento.id.desc()))).all()
    pessoas = da_loja(User, loja_id).where(User.id.in_({feito.usuario_id for feito, _ in linhas}))
    quem = {usuario.id: usuario.nome for usuario in (await session.exec(pessoas)).all()}
    return [MovimentoSaida(**feito.model_dump(), registrado_por=quem[feito.usuario_id], pedido_numero=numero) for feito, numero in linhas]


async def lancar(session: AsyncSession, contexto: Contexto, tipo: TipoMovimento, dados: EntradaDados) -> MovimentoSaida:
    """Escreve uma linha no livro. A perda entra negativa; a contagem informa o total contado e entra como a diferença para o saldo."""
    produto = await buscar_da_loja(session, Product, dados.produto_id, contexto.loja_id, "Produto não encontrado")
    # Segura o produto até o fim da gravação: dois lançamentos nele ao mesmo tempo entram um depois do outro, e a segunda
    # contagem já calcula a diferença com o saldo que a primeira deixou. Também confere o tipo como ele está agora.
    travar = da_loja(Product, contexto.loja_id).where(Product.id == produto.id).with_for_update(key_share=True)
    produto = (await session.exec(travar, execution_options={"populate_existing": True})).one()
    # A categoria é lida só depois da trava do produto, que pode ter acabado de mudar de categoria.
    desligadas = await segurar_desligadas(session, contexto.loja_id, [produto])
    if not controla_estoque(produto, desligadas):
        composto = "Produto composto não tem estoque próprio: lance nos ingredientes"
        motivo = composto if categoria_controla(produto, desligadas) else "A categoria deste produto não controla estoque"
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=motivo)
    quantidade = dados.quantidade
    if tipo is TipoMovimento.PERDA:
        quantidade = -quantidade
    elif tipo is TipoMovimento.CONTAGEM:
        # Mesmo quando a diferença é zero a linha entra: fica o registro de que contou.
        quantidade -= (await somar_livro(session, contexto.loja_id, [produto.id])).get(produto.id, 0)
    movimento = StockMovement(loja_id=contexto.loja_id, produto_id=produto.id, tipo=tipo, quantidade=quantidade, motivo=dados.motivo, usuario_id=contexto.usuario.id)
    session.add(movimento)
    await session.commit()
    return MovimentoSaida(**movimento.model_dump(), registrado_por=contexto.usuario.nome)


@dataclass(frozen=True)
class CadastroDaVenda:
    """O cadastro que um pedido usa, parado até o fim da gravação: os produtos vendidos e os que eles gastam, e, por produto vendido, a receita e os adicionais pelo nome."""

    produtos: dict[int, Product]
    receitas: defaultdict[int, list[RecipeItem]]
    adicionais: defaultdict[int, dict[str, Addon]]


async def _ler_receitas(session: AsyncSession, loja_id: int, itens: list[ItemDoPedidoDados]) -> tuple[defaultdict[int, list[RecipeItem]], defaultdict[int, dict[str, Addon]], set[int]]:
    """As receitas e os adicionais dos produtos vendidos, e o número de todo produto envolvido: os vendidos, os da receita e os dos adicionais escolhidos."""
    vendidos = {item.produto_id for item in itens if 0 < item.produto_id <= MAIOR_ID}
    receitas, adicionais = defaultdict(list), defaultdict(dict)
    for linha in (await session.exec(da_loja(RecipeItem, loja_id).where(RecipeItem.produto_id.in_(vendidos)))).all():
        receitas[linha.produto_id].append(linha)
    # O cadastro antigo aceitava dois adicionais de mesmo nome: vale sempre o primeiro.
    for linha in (await session.exec(da_loja(Addon, loja_id).where(Addon.produto_id.in_(vendidos)).order_by(Addon.id))).all():
        adicionais[linha.produto_id].setdefault(linha.nome, linha)
    # O nome que o produto não tem é recusado depois, já com a trava.
    escolhidos = [adicionais[item.produto_id][nome] for item in itens for nome in item.adicionais if nome in adicionais[item.produto_id]]
    gastos = [linha.ingrediente_id for linha in (*escolhidos, *(linha for receita in receitas.values() for linha in receita))]
    return receitas, adicionais, vendidos | {numero for numero in gastos if numero is not None}


async def segurar_venda(session: AsyncSession, loja_id: int, itens: list[ItemDoPedidoDados]) -> CadastroDaVenda:
    """Trava todos os produtos envolvidos numa passada só, na ordem do número e com a mesma trava de quem altera o cadastro ou lança no estoque: nem o preço nem o saldo mudam entre a conta e o registro."""
    while True:
        *_, travados = await _ler_receitas(session, loja_id, itens)
        async with session.begin_nested() as tentativa:
            travar = da_loja(Product, loja_id).where(Product.id.in_(travados)).order_by(Product.id).with_for_update(key_share=True)
            produtos = {produto.id: produto for produto in (await session.exec(travar, execution_options={"populate_existing": True})).all()}
            # A receita pode ter mudado entre a leitura e a trava. A de agora já não muda.
            receitas, adicionais, envolvidos = await _ler_receitas(session, loja_id, itens)
            if envolvidos <= travados:
                return CadastroDaVenda(produtos, receitas, adicionais)
            # Travar agora só o ingrediente novo sairia da ordem do número, e duas gravações ficariam presas uma à espera da outra: solta todos e recomeça.
            await tentativa.rollback()


def _escrever_quantidade(milesimos: int, unidade: Unidade) -> str:
    inteiro, resto = divmod(milesimos, UMA_UNIDADE)
    return f"{inteiro},{resto:03} {unidade.value}" if resto or unidade is not Unidade.UN else f"{inteiro} {unidade.value}"


async def calcular_baixa(session: AsyncSession, loja_id: int, itens: list[ItemDoPedidoDados], cadastro: CadastroDaVenda) -> dict[int, int]:
    """Quanto o pedido inteiro tira de cada produto controlado. Recusa o pedido se algum não basta. Só com o cadastro travado por `segurar_venda`."""
    desligadas = await segurar_desligadas(session, loja_id, cadastro.produtos.values())
    gasto = Counter()
    for item in itens:
        produto = cadastro.produtos[item.produto_id]
        # O produto de uma categoria que não controla estoque não gasta nada, nem os ingredientes que controlam.
        if not categoria_controla(produto, desligadas):
            continue
        escolhidos = [cadastro.adicionais[produto.id][nome] for nome in item.adicionais]
        dos_adicionais = [(adicional.ingrediente_id, adicional.quantidade) for adicional in escolhidos if adicional.ingrediente_id is not None]
        for numero, quantidade in (*gasto_de_uma_unidade(produto, cadastro.receitas[produto.id]).items(), *dos_adicionais):
            gasto[numero] += quantidade * item.unidades
    saldos = await somar_livro(session, loja_id, gasto.keys())
    baixa = _so_controlados(gasto, saldos, cadastro.produtos, desligadas)
    for numero, quantidade in baixa.items():
        if quantidade > saldos[numero]:
            falta, resta = cadastro.produtos[numero], max(saldos[numero], 0)
            detalhe = f"Falta estoque de {falta.nome} para este pedido. Resta: {_escrever_quantidade(resta, falta.unidade)}"
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detalhe)
    return baixa


async def desfazer_venda(session: AsyncSession, contexto: Contexto, pedido_id: int, motivo: str, lanche_feito: bool) -> None:
    """Devolve ao livro o que o pedido tirou, lido do próprio livro: a receita e a categoria podem ter mudado depois. O lanche já feito não volta à prateleira: a perda tira de novo, e fica separada das vendas. Quem chama já segura o pedido, e é quem grava."""
    do_pedido = da_loja(StockMovement, contexto.loja_id).where(StockMovement.pedido_id == pedido_id, StockMovement.tipo == TipoMovimento.VENDA)
    vendas = (await session.exec(do_pedido.order_by(StockMovement.produto_id))).all()
    # A mesma trava de quem lança e de quem vende: a contagem feita ao mesmo tempo ou vem antes, ou já conta com o que voltou.
    await session.exec(da_loja(Product, contexto.loja_id).where(Product.id.in_([venda.produto_id for venda in vendas])).order_by(Product.id).with_for_update(key_share=True))
    quem = {"loja_id": contexto.loja_id, "usuario_id": contexto.usuario.id, "pedido_id": pedido_id, "motivo": motivo}
    for tipo, sinal in ((TipoMovimento.CANCELAMENTO, -1), (TipoMovimento.PERDA, 1)) if lanche_feito else ((TipoMovimento.CANCELAMENTO, -1),):
        session.add_all([StockMovement(produto_id=venda.produto_id, tipo=tipo, quantidade=sinal * venda.quantidade, **quem) for venda in vendas])
