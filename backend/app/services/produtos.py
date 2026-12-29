"""Regras do cadastro de categorias e de produtos."""
from collections import defaultdict

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import MAIOR_ID, Contexto, buscar_da_loja, da_loja, no_dicionario
from app.models import Addon, Category, Perfil, Product, RecipeItem, TipoProduto
from app.schemas.produtos import CategoriaDados, ProdutoDados, ProdutoDoDono, ProdutoSaida
from app.services.estoque import calcular_disponivel, controla_estoque, gasto_de_uma_unidade, listar_com_saldo, segurar_desligadas, somar_livro


async def listar_categorias(session: AsyncSession, loja_id: int) -> list[Category]:
    return list((await session.exec(da_loja(Category, loja_id).order_by(Category.ordem, no_dicionario(Category.nome), Category.id))).all())


async def salvar_categoria(session: AsyncSession, loja_id: int, dados: CategoriaDados, categoria_id: int | None = None) -> Category:
    """Sem número, cria a categoria; com número, altera a que já existe na loja."""
    categoria = Category(loja_id=loja_id) if categoria_id is None else await buscar_da_loja(session, Category, categoria_id, loja_id, "Categoria não encontrada")
    session.add(categoria.sqlmodel_update(dados.model_dump()))
    try:
        await session.commit()
    except IntegrityError:
        # Quem garante o nome único na loja é o banco: vale também para dois cadastros ao mesmo tempo.
        await session.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Já existe uma categoria com esse nome") from None
    return categoria


def _montar[Saida: ProdutoSaida](saida: type[Saida], produto: Product, receita: list[RecipeItem], adicionais: list[Addon], saldos: dict[int, int], produtos: dict[int, Product], desligadas: set[int | None]) -> Saida:
    # O adicional é escolha de quem compra, e não entra na conta.
    disponivel, situacao = calcular_disponivel(produto, gasto_de_uma_unidade(produto, receita), saldos, produtos, desligadas)
    calculados = {"controla_estoque": controla_estoque(produto, desligadas), "disponivel": disponivel, "situacao": situacao, "receita": receita, "adicionais": adicionais}
    return saida.model_validate(produto.model_dump() | calculados, from_attributes=True)


async def listar_produtos(session: AsyncSession, contexto: Contexto) -> list[ProdutoDoDono] | list[ProdutoSaida]:
    """Três consultas, tenha a loja um produto ou mil: os produtos com os saldos e as categorias, as receitas e os adicionais."""
    loja_id = contexto.loja_id
    # O custo é só do dono: para os outros perfis o campo nem existe na resposta.
    saida = ProdutoDoDono if contexto.usuario.perfil is Perfil.DONO else ProdutoSaida
    produtos, saldos, desligadas = await listar_com_saldo(session, loja_id)
    por_numero = {produto.id: produto for produto in produtos}
    # As linhas da loja inteira, separadas por produto e na ordem em que foram gravadas.
    receitas, adicionais = defaultdict(list), defaultdict(list)
    for tabela, do_produto in ((RecipeItem, receitas), (Addon, adicionais)):
        for linha in (await session.exec(da_loja(tabela, loja_id).order_by(tabela.id))).all():
            do_produto[linha.produto_id].append(linha)
    return [_montar(saida, produto, receitas[produto.id], adicionais[produto.id], saldos, por_numero, desligadas) for produto in produtos]


def _recusar(motivo: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=motivo)


async def _conferir_ingredientes(session: AsyncSession, loja_id: int, dados: ProdutoDados, produto_id: int | None) -> dict[int, Product]:
    """Recusa a receita e os adicionais que quebram uma regra do cadastro, e segura até o fim da gravação o que conferiu: devolve o produto e os ingredientes, por número."""
    composto, na_receita = dados.tipo is TipoProduto.COMPOSTO, [item.ingrediente_id for item in dados.receita]
    if na_receita and not composto:
        raise _recusar("Produto vendido por unidade não tem receita")
    if composto and not na_receita:
        raise _recusar("Produto composto precisa de pelo menos um ingrediente")
    if len(set(na_receita)) != len(na_receita):
        raise _recusar("O mesmo ingrediente não aparece duas vezes na receita")
    if any((adicional.ingrediente_id is None) != (adicional.quantidade is None) for adicional in dados.adicionais):
        raise _recusar("No adicional, ingrediente e quantidade vêm juntos: os dois ou nenhum")
    # É pelo nome que o pedido escolhe o adicional.
    if len({adicional.nome.lower() for adicional in dados.adicionais}) != len(dados.adicionais):
        raise _recusar("Dois adicionais do mesmo produto não têm o mesmo nome")
    usados = {*na_receita, *(adicional.ingrediente_id for adicional in dados.adicionais if adicional.ingrediente_id is not None)}
    if produto_id in usados:
        raise _recusar("Um produto não é ingrediente dele mesmo")
    # Trava o produto e os ingredientes até o fim da gravação, sempre na ordem do número, para duas gravações nunca
    # ficarem presas uma à espera da outra: quem grava ao mesmo tempo aguarda aqui e confere já com o que a primeira deixou.
    cabem = sorted(numero for numero in usados | {produto_id or 0} if 0 < numero <= MAIOR_ID)
    travar = da_loja(Product, loja_id).where(Product.id.in_(cabem)).order_by(Product.id).with_for_update(key_share=True)
    travados = {produto.id: produto for produto in (await session.exec(travar, execution_options={"populate_existing": True})).all()}
    # O ingrediente de outra loja recebe o mesmo 404 de um que não existe.
    if not usados <= travados.keys():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ingrediente não encontrado")
    if any(travados[numero].tipo is TipoProduto.COMPOSTO for numero in usados):
        raise _recusar("Produto composto não é ingrediente de outro produto")
    for tabela in (RecipeItem, Addon) if composto and produto_id is not None else ():
        if (await session.exec(da_loja(tabela, loja_id).where(tabela.ingrediente_id == produto_id).limit(1))).first() is not None:
            raise _recusar("Produto que já é ingrediente de outro não pode virar composto")
    return travados


async def _codigo_repetido(session: AsyncSession, loja_id: int, codigo: str | None) -> HTTPException:
    outro = (await session.exec(da_loja(Product, loja_id).where(Product.codigo_de_barras == codigo))).first()
    # Entre a recusa do banco e esta consulta, o outro produto pode ter largado o código.
    de_quem = f"do produto {outro.nome}" if outro else "de outro produto"
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Este código de barras já é {de_quem}")


async def salvar_produto(session: AsyncSession, loja_id: int, dados: ProdutoDados, produto_id: int | None = None) -> ProdutoDoDono:
    """Sem número, cria o produto; com número, troca o cadastro inteiro do que já existe na loja. A resposta traz o custo: só o dono cadastra."""
    produto = Product(loja_id=loja_id) if produto_id is None else await buscar_da_loja(session, Product, produto_id, loja_id, "Produto não encontrado")
    if dados.categoria_id is not None:
        # A categoria de outra loja recebe o mesmo 404 de uma que não existe.
        await buscar_da_loja(session, Category, dados.categoria_id, loja_id, "Categoria não encontrada")
    travados = await _conferir_ingredientes(session, loja_id, dados, produto_id)
    # Só depois da trava, que é a mesma de quem lança no estoque: um lançamento feito ao mesmo tempo ou já está nesta soma, ou espera a gravação acabar.
    saldos = await somar_livro(session, loja_id, travados.keys())
    vira_composto = dados.tipo is TipoProduto.COMPOSTO and produto.tipo is not TipoProduto.COMPOSTO
    if produto_id in saldos and (vira_composto or dados.unidade != produto.unidade):
        raise _recusar("Produto que já teve movimento no estoque não troca de unidade nem vira composto: cadastre um produto novo e desative este")
    for tabela in (RecipeItem, Addon) if produto_id is not None else ():
        for antiga in (await session.exec(da_loja(tabela, loja_id).where(tabela.produto_id == produto_id))).all():
            await session.delete(antiga)
    session.add(produto.sqlmodel_update(dados.model_dump(exclude={"receita", "adicionais"})))
    try:
        # As linhas antigas saem do banco antes de as novas entrarem, e o produto novo ganha o seu número.
        await session.flush()
    except IntegrityError as erro:
        # Quem garante o código único na loja é o banco: vale também para dois cadastros ao mesmo tempo. Outra recusa dele não é culpa do código.
        if "produtos_codigo_unico_na_loja" not in str(erro.orig):
            raise
        await session.rollback()
        raise await _codigo_repetido(session, loja_id, dados.codigo_de_barras) from None
    receita = [RecipeItem(loja_id=loja_id, produto_id=produto.id, **item.model_dump()) for item in dados.receita]
    adicionais = [Addon(loja_id=loja_id, produto_id=produto.id, **adicional.model_dump()) for adicional in dados.adicionais]
    session.add_all(receita + adicionais)
    desligadas = await segurar_desligadas(session, loja_id, [produto, *travados.values()])
    await session.commit()
    return _montar(ProdutoDoDono, produto, receita, adicionais, saldos, travados, desligadas)
