"""Cada categoria diz se controla estoque: a lanchonete controla as bebidas, e não os lanches. Quantidades em milésimos, e o mínimo de todo produto é 6.000."""
import asyncio

import pytest

from app import database as app_database
from app.models import Category, Perfil, Product
from tests.ajudas import FALTA, anotar_consultas, criar_acesso, em_fila, gravar, lancar, montar_lanchonete, plantar_movimento, ver

LANCAR = ("entradas", "perdas", "contagens")
RECUSA = {"detail": "A categoria deste produto não controla estoque"}
SEM_LIMITE = (False, None, "ok")


async def categoria(client, quem, nome: str, controla: bool) -> dict:
    return (await gravar(client, quem, "categorias", nome=nome, controla_estoque=controla)).json()


async def ligar(client, quem, alvo: dict, controla: bool):
    """Liga ou desliga o controle, sem mudar o resto da categoria."""
    return await gravar(client, quem, f"categorias/{alvo['id']}", **alvo | {"controla_estoque": controla})


async def alterar(client, quem, produto: dict, **campos):
    return await gravar(client, quem, f"produtos/{produto['id']}", **produto | campos)


def venda(produto: dict) -> tuple[bool, int | None, str]:
    return produto["controla_estoque"], produto["disponivel"], produto["situacao"]


async def vendas(client, quem) -> dict[str, tuple[bool, int | None, str]]:
    """Pelo nome do produto: se controla estoque, quantos dá para vender e a situação."""
    return {produto["nome"]: venda(produto) for produto in await ver(client, quem, "produtos")}


async def saldos(client, quem) -> dict[str, tuple[int | None, int, str]]:
    """Pelo nome do produto, na rota dos saldos: a categoria, o saldo e a situação."""
    return {linha["nome"]: (linha["categoria_id"], linha["saldo"], linha["situacao"]) for linha in await ver(client, quem, "estoque/saldos")}


# O que cada perfil recebe ao criar e alterar a categoria, ao lançar entrada, perda e contagem, e ao ver os saldos.
@pytest.mark.parametrize(("perfil", "esperadas"), [(Perfil.DONO, [201, 200, 422, 422, 422, 200]), (Perfil.ATENDENTE, [403, 403, 422, 422, 403, 200]), (Perfil.COZINHA, [403] * 6)])
async def test_so_o_dono_liga_e_desliga_e_o_controle_vem_sempre_e_aparece_para_todos(client, dono, perfil, esperadas):
    lanches = await categoria(client, dono, "Lanches", False)
    batata = (await gravar(client, dono, "produtos", nome="Batata", categoria_id=lanches["id"])).json()
    quem = dono if perfil is Perfil.DONO else await criar_acesso("Lanchonete A", perfil, dono.loja_id)
    assert lanches == {"id": lanches["id"], "nome": "Lanches", "ordem": 1, "controla_estoque": False}
    assert (await ver(client, quem, "categorias"), await vendas(client, quem)) == ([lanches], {"Batata": SEM_LIMITE})

    respostas = [await gravar(client, quem, "categorias", nome="Porções", controla_estoque=False), await gravar(client, quem, f"categorias/{lanches['id']}", nome="Lanches", controla_estoque=False)]
    respostas += [await lancar(client, quem, rota, batata, motivo="Caiu") for rota in LANCAR]
    respostas.append(await client.get("/api/estoque/saldos", headers=quem.cabecalho))
    recusas = [await gravar(client, dono, rota, nome="Doces", controla_estoque=valor) for rota in ("categorias", f"categorias/{lanches['id']}") for valor in (FALTA, None, "sim", 1)]

    assert [resposta.status_code for resposta in respostas] == esperadas and [resposta.status_code for resposta in recusas] == [422] * 8
    assert (await ver(client, quem, "categorias"))[0] == lanches
    # Quem não é dono também não liga: a categoria e o produto continuam como estavam.
    ligada = await ligar(client, quem, lanches, True)
    assert ligada.status_code == esperadas[1] and (await ver(client, dono, "categorias"))[0] == lanches | {"controla_estoque": perfil is Perfil.DONO}


async def test_produto_de_categoria_que_nao_controla_vende_sem_limite_sai_dos_saldos_e_recusa_lancamento(client, dono):
    bebidas, lanches, itens = await categoria(client, dono, "Bebidas", True), await categoria(client, dono, "Lanches", False), await montar_lanchonete(client, dono)
    refri, batata = [(await gravar(client, dono, "produtos", nome=nome, categoria_id=bebidas["id"])).json() for nome in ("Refri", "Batata")]
    for produto, contado in ((refri, 9000), (batata, 0), (itens["pao"], 7000), (itens["bacon"], 0)):
        assert (await lancar(client, dono, "contagens", produto, contado)).status_code == 201
    hoje = {"Bacon": (True, 0, "esgotado"), "Hambúrguer": (True, None, "ok"), "Pão": (True, 7, "ok"), "Refri": (True, 9, "ok")}
    prateleira = {"Bacon": (None, 0, "esgotado"), "Hambúrguer": (None, 0, "sem_contagem"), "Pão": (None, 7000, "ok"), "Refri": (bebidas["id"], 9000, "ok")}
    assert await vendas(client, dono) == hoje | {"Batata": (True, 0, "esgotado"), "X-bacon": (False, 0, "esgotado")}
    assert await saldos(client, dono) == prateleira | {"Batata": (bebidas["id"], 0, "esgotado")}
    livro = await ver(client, dono, "estoque/movimentos")

    # A batata tem movimento antigo e o bacon do x-bacon acabou: mudam de categoria, e na mesma hora os dois vendem sem limite.
    mudados = [await alterar(client, dono, produto, categoria_id=lanches["id"]) for produto in (batata, itens["xbacon"])]
    novo = await gravar(client, dono, "produtos", **itens["xbacon"] | {"nome": "X-tudo", "categoria_id": lanches["id"]})
    recusas = [await lancar(client, dono, rota, produto, motivo="Caiu") for produto in (batata, itens["xbacon"]) for rota in LANCAR]

    assert [(resposta.status_code, venda(resposta.json())) for resposta in (*mudados, novo)] == [(200, SEM_LIMITE), (200, SEM_LIMITE), (201, SEM_LIMITE)]
    assert [(resposta.status_code, resposta.json()) for resposta in recusas] == [(422, RECUSA)] * 6
    # Quem é de categoria que controla, ou não tem categoria, continua como estava.
    assert await vendas(client, dono) == hoje | {"Batata": SEM_LIMITE, "X-bacon": SEM_LIMITE, "X-tudo": SEM_LIMITE}
    assert (await saldos(client, dono), await ver(client, dono, "estoque/movimentos")) == (prateleira, livro)
    # A regra de quem já teve movimento não depende da categoria: a batata não troca de unidade nem vira composto.
    trocas = [await alterar(client, dono, batata, categoria_id=lanches["id"], **campos) for campos in ({"unidade": "kg"}, {"tipo": "composto", "receita": itens["xbacon"]["receita"]})]
    assert [resposta.status_code for resposta in trocas] == [422, 422]
    # De volta às bebidas, ou sem categoria, o saldo antigo vale na mesma hora, e ela aceita lançamento.
    for destino in (bebidas["id"], None):
        assert venda((await alterar(client, dono, batata, categoria_id=destino)).json()) == (True, 0, "esgotado")
        assert await saldos(client, dono) == prateleira | {"Batata": (destino, 0, "esgotado")}
    assert (await lancar(client, dono, "entradas", batata, 8000)).status_code == 201 and (await vendas(client, dono))["Batata"] == (True, 8, "ok")


# O saldo do bacon, que não é controlado, e o do pão, que é: o x-bacon conta só pelo pão. Com 6.000 cada um estaria no mínimo, e com zero, esgotado.
@pytest.mark.parametrize(("bacon", "pao", "esperado"), [(0, 9000, (False, 9, "ok")), (6000, 9000, (False, 9, "ok")), (0, 6000, (False, 6, "acabando")), (9000, 0, (False, 0, "esgotado")), (0, None, SEM_LIMITE)])
async def test_ingrediente_de_categoria_que_nao_controla_nao_limita_nem_avisa(client, dono, bacon, pao, esperado):
    bebidas, frios, itens = await categoria(client, dono, "Bebidas", True), await categoria(client, dono, "Frios", False), await montar_lanchonete(client, dono)
    for chave, saldo in (("bacon", bacon), ("pao", pao)):
        if saldo is not None:
            await plantar_movimento(dono, itens[chave], "entrada", saldo)
    await alterar(client, dono, itens["bacon"], categoria_id=frios["id"])

    # O composto é de uma categoria que controla. Ao alterar, ao criar e na lista, a conta é a mesma.
    xbacon = itens["xbacon"] | {"categoria_id": bebidas["id"]}
    gravados = [await alterar(client, dono, xbacon), await gravar(client, dono, "produtos", **xbacon | {"nome": "X-novo"})]

    assert [(resposta.status_code, venda(resposta.json())) for resposta in gravados] == [(200, esperado), (201, esperado)]
    agora = await vendas(client, dono)
    assert (agora["X-bacon"], agora["X-novo"], agora["Bacon"]) == (esperado, esperado, SEM_LIMITE)


async def test_desligar_e_ligar_de_novo_nao_toca_no_livro_e_o_saldo_volta_a_ser_o_de_antes(client, dono):
    bebidas = await categoria(client, dono, "Bebidas", True)
    refri, suco = [(await gravar(client, dono, "produtos", nome=nome, categoria_id=bebidas["id"])).json() for nome in ("Refri", "Suco")]
    for rota, quantidade in (("entradas", 9000), ("perdas", 1000), ("contagens", 5000)):
        await lancar(client, dono, rota, refri, quantidade, motivo="Balanço")
    antes = [await ver(client, dono, rota) for rota in ("produtos", "estoque/saldos", "estoque/movimentos")]
    assert len(antes[2]) == 3 and [(linha["categoria_id"], linha["saldo"]) for linha in antes[1]] == [(bebidas["id"], 5000), (bebidas["id"], 0)]

    for _ in range(2):
        # A segunda chamada igual não muda nada e recebe a mesma resposta.
        desligadas = [await ligar(client, dono, bebidas, False) for _ in range(2)]
        assert [(resposta.status_code, resposta.json()) for resposta in desligadas] == [(200, bebidas | {"controla_estoque": False})] * 2
        assert (await vendas(client, dono), await saldos(client, dono)) == ({"Refri": SEM_LIMITE, "Suco": SEM_LIMITE}, {})
        assert (await lancar(client, dono, "contagens", suco, 1000)).json() == RECUSA and await ver(client, dono, "estoque/movimentos") == antes[2]
        assert (await ligar(client, dono, bebidas, True)).json() == bebidas
        assert [await ver(client, dono, rota) for rota in ("produtos", "estoque/saldos", "estoque/movimentos")] == antes


async def test_lancamento_ao_mesmo_tempo_que_o_desligamento_ou_a_mudanca_de_categoria_entra_inteiro_ou_e_recusado(client, dono):
    bebidas, lanches = await categoria(client, dono, "Bebidas", True), await categoria(client, dono, "Lanches", False)
    refri = (await gravar(client, dono, "produtos", categoria_id=bebidas["id"])).json()

    # O lançamento chega primeiro: o desligamento espera, e só responde com a linha já no livro.
    lancado, desligada = await em_fila(bebidas, lancar(client, dono, "entradas", refri, 5000), ligar(client, dono, bebidas, False), tabela=Category)
    assert (lancado.status_code, desligada.status_code, await saldos(client, dono)) == (201, 200, {})
    # O desligamento chega primeiro: o lançamento, que começou com a categoria ligada, espera e é recusado.
    await ligar(client, dono, bebidas, True)
    desligada, recusado = await em_fila(bebidas, ligar(client, dono, bebidas, False), lancar(client, dono, "entradas", refri, 7000), tabela=Category)
    assert (desligada.status_code, recusado.status_code, recusado.json()) == (200, 422, RECUSA)
    # O mesmo vale quando é o produto que muda para uma categoria que não controla, e quando ele volta.
    await ligar(client, dono, bebidas, True)
    mudado, recusado = await em_fila(refri, alterar(client, dono, refri, categoria_id=lanches["id"]), lancar(client, dono, "entradas", refri, 7000))
    assert (mudado.status_code, recusado.status_code, recusado.json()) == (200, 422, RECUSA)
    mudado, lancado = await em_fila(refri, alterar(client, dono, refri, categoria_id=bebidas["id"]), lancar(client, dono, "entradas", refri, 2000))

    assert (mudado.status_code, lancado.status_code, await saldos(client, dono)) == (200, 201, {"Refrigerante lata": (bebidas["id"], 7000, "ok")})


async def test_desligar_lancar_e_gravar_produto_ao_mesmo_tempo_nunca_ficam_presos_um_no_outro(client, dono):
    categorias, itens = [await categoria(client, dono, nome, True) for nome in ("Bebidas", "Frios", "Lanches")], await montar_lanchonete(client, dono)
    await asyncio.gather(*[ver(client, dono, "produtos") for _ in range(12)])

    for rodada in range(6):
        # Os produtos trocam de categoria enquanto as três ligam ou desligam e os ingredientes recebem entrada.
        gravacoes = [alterar(client, dono, itens[chave], categoria_id=categorias[(rodada + passo) % 3]["id"]) for passo, chave in enumerate(("xbacon", "bacon", "pao", "carne"))]
        gravacoes += [ligar(client, dono, alvo, bool(rodada % 2)) for alvo in categorias]
        lancamentos = [lancar(client, dono, "entradas", itens[chave]) for chave in ("pao", "carne", "bacon")]
        async with asyncio.timeout(20):
            respostas = await asyncio.gather(*gravacoes, *lancamentos)
        # O banco desfaz uma das gravações quando duas ficam presas: a resposta seria um erro, e não uma destas.
        assert {resposta.status_code for resposta in respostas[:7]} == {200} and {resposta.status_code for resposta in respostas[7:]} <= {201, 422}

    # A última rodada deixou as três ligadas: o que foi aceito está inteiro no livro.
    livro = await ver(client, dono, "estoque/movimentos")
    assert sum(saldo for _, saldo, _ in (await saldos(client, dono)).values()) == 1000 * len(livro)


async def test_categoria_de_outra_loja_nunca_conta(client, dono, outra_loja):
    minhas, alheias = [await categoria(client, quem, "Bebidas", controla) for quem, controla in ((dono, True), (outra_loja, False))]
    refri, itens = (await gravar(client, dono, "produtos", nome="Refri", categoria_id=minhas["id"])).json(), await montar_lanchonete(client, dono)
    alheio = (await gravar(client, outra_loja, "produtos", nome="Suco", categoria_id=alheias["id"])).json()
    recusas = [await ligar(client, outra_loja, minhas, False), await ligar(client, dono, alheias, True), await lancar(client, dono, "entradas", alheio)]
    assert [resposta.status_code for resposta in recusas] == [404] * 3
    # Um produto desta loja na categoria da outra só existiria por defeito: nem assim ela desliga o controle.
    async with app_database.async_session_maker() as session:
        (await session.get(Product, itens["pao"]["id"])).categoria_id = alheias["id"]
        await session.commit()

    assert [(await lancar(client, dono, "entradas", produto, 7000)).status_code for produto in (refri, itens["pao"])] == [201, 201]
    assert venda((await alterar(client, dono, itens["xbacon"])).json()) == (False, 7, "ok")
    controlados = {"Bacon": (True, None, "ok"), "Hambúrguer": (True, None, "ok"), "Pão": (True, 7, "ok"), "Refri": (True, 7, "ok")}
    assert (await vendas(client, dono), await vendas(client, outra_loja)) == (controlados | {"X-bacon": (False, 7, "ok")}, {"Suco": SEM_LIMITE})
    assert (set(await saldos(client, dono)), await saldos(client, outra_loja)) == (set(controlados), {})


async def test_as_listas_fazem_as_mesmas_consultas_com_uma_categoria_ou_com_varias(client, dono, engine):
    async def contar() -> list[int]:
        contagens = []
        for rota in ("categorias", "produtos", "estoque/saldos"):
            comandos.clear()
            assert await ver(client, dono, rota)
            contagens.append(len(comandos))
        return contagens

    comandos = anotar_consultas(engine)
    await gravar(client, dono, "produtos", categoria_id=(await categoria(client, dono, "Bebidas", True))["id"])
    com_uma = await contar()
    for numero in range(6):
        nova = await categoria(client, dono, f"Categoria {numero}", bool(numero % 2))
        for item in (await montar_lanchonete(client, dono)).values():
            await alterar(client, dono, item, categoria_id=nova["id"])

    assert len(await ver(client, dono, "produtos")) == 25 and len(await ver(client, dono, "estoque/saldos")) == 10 and await contar() == com_uma
