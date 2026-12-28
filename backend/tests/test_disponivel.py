"""Quantos de cada produto ainda dá para vender. Na lanchonete, o x-bacon gasta 1 pão, 1 hambúrguer e 0,050 kg de bacon. O mínimo de todos é 6.000 milésimos."""
import pytest

from tests.ajudas import anotar_consultas, em_fila, gravar, lancar, montar_lanchonete, plantar_movimento, ver

RECUSA = {"detail": "Produto que já teve movimento no estoque não troca de unidade nem vira composto: cadastre um produto novo e desative este"}
# O mínimo e o saldo do produto por unidade, e o que se espera. Saldo nulo é nunca ter tido movimento, que é diferente de ter saldo zero.
POR_UNIDADE = [
    (6000, None, (None, "ok")), (6000, 7999, (7, "ok")), (6000, 6000, (6, "acabando")), (6000, 1000, (1, "acabando")), (6000, 999, (0, "esgotado")), (6000, -1500, (0, "esgotado")),
    (0, 1000, (1, "ok")), (0, 999, (0, "esgotado")), (0, 0, (0, "esgotado")), (0, None, (None, "ok")),
    # O saldo e a contagem de unidades passam do que cabe em 32 bits.
    (6000, 5_000_000_000_999, (5_000_000_000, "ok")),
]
# Os saldos do pão, do hambúrguer e do bacon, e o que se espera do x-bacon.
COMPOSTO = [
    ((10_000, 8999, 7000), (8, "ok")),
    # O bacon acaba primeiro: 449 milésimos dão para 8, e 49 não dão para nenhum.
    ((90_000, 90_000, 449), (8, "acabando")), ((90_000, 90_000, 49), (0, "esgotado")),
    # O bacon está no mínimo e dá para 120: quem acaba primeiro é o pão, que está acima do mínimo, e mesmo assim o aviso aparece.
    ((7000, 90_000, 6000), (7, "acabando")), ((7000, 90_000, 6001), (7, "ok")),
    # Quem não tem movimento não limita nem avisa; quem tem saldo zero ou negativo limita, e o negativo conta como zero.
    ((None, 8000, 7000), (8, "ok")), ((None, None, 7000), (140, "ok")), ((None, None, None), (None, "ok")),
    ((0, None, None), (0, "esgotado")), ((-3000, 90_000, 90_000), (0, "esgotado")),
]


async def disponiveis(client, quem) -> dict[str, tuple[int | None, str]]:
    """Pelo nome do produto: quantos dá para vender e a situação."""
    return {produto["nome"]: (produto["disponivel"], produto["situacao"]) for produto in await ver(client, quem, "produtos")}


async def situacoes(client, quem) -> dict[str, tuple[int, str]]:
    """Pelo nome do produto, na rota dos saldos: o saldo e a situação."""
    return {linha["nome"]: (linha["saldo"], linha["situacao"]) for linha in await ver(client, quem, "estoque/saldos")}


def receita_de(*itens: tuple[dict, int]) -> dict:
    return {"tipo": "composto", "receita": [{"ingrediente_id": produto["id"], "quantidade": quantidade} for produto, quantidade in itens]}


@pytest.mark.parametrize(("minimo", "saldo", "esperado"), POR_UNIDADE)
async def test_produto_por_unidade_conta_unidades_inteiras_do_saldo_e_sem_movimento_vende_sem_limite(client, dono, minimo, saldo, esperado):
    refri = (await gravar(client, dono, "produtos", estoque_minimo=999_999_999)).json()
    if saldo is not None:
        await plantar_movimento(dono, refri, "entrada", saldo)

    # A resposta de quem altera já vem com a conta certa, feita com o mínimo que acabou de ser gravado.
    alterado = await gravar(client, dono, f"produtos/{refri['id']}", estoque_minimo=minimo)

    assert (alterado.status_code, alterado.json()["disponivel"], alterado.json()["situacao"]) == (200, *esperado)
    assert await ver(client, dono, "produtos") == [alterado.json()]


@pytest.mark.parametrize(("saldos", "esperado"), COMPOSTO)
async def test_composto_conta_pelo_ingrediente_que_acaba_primeiro_e_avisa_se_algum_esta_no_minimo(client, dono, saldos, esperado):
    itens = await montar_lanchonete(client, dono)
    for chave, saldo in zip(("pao", "carne", "bacon"), saldos, strict=True):
        if saldo is not None:
            await plantar_movimento(dono, itens[chave], "entrada", saldo)
    # O mínimo do próprio composto é outro, e não vale: quem avisa é o mínimo de cada ingrediente.
    cadastro = {"nome": "X-bacon", "estoque_minimo": 0, **receita_de((itens["pao"], 1000), (itens["carne"], 1000), (itens["bacon"], 50))}

    gravados = [await gravar(client, dono, rota, **cadastro) for rota in (f"produtos/{itens['xbacon']['id']}", "produtos")]

    # Ao alterar, ao criar e na lista, a conta é a mesma.
    assert [(resposta.status_code, resposta.json()["disponivel"], resposta.json()["situacao"]) for resposta in gravados] == [(200, *esperado), (201, *esperado)]
    assert (await ver(client, dono, "produtos"))[-2:] == [resposta.json() for resposta in gravados]


async def test_adicional_nao_entra_na_conta_nem_do_composto_nem_do_produto_por_unidade(client, dono):
    itens = await montar_lanchonete(client, dono)
    for chave, contado in (("pao", 9000), ("bacon", 0)):
        await lancar(client, dono, "contagens", itens[chave], contado)
    com_bacon = {"adicionais": [{"nome": "Bacon extra", "preco_centavos": 500, "ingrediente_id": itens["bacon"]["id"], "quantidade": 50}]}

    gravados = [await gravar(client, dono, "produtos", **campos, **com_bacon) for campos in ({"nome": "X-salada", **receita_de((itens["pao"], 1000))}, {"nome": "Batata"})]

    assert [(resposta.json()["disponivel"], resposta.json()["situacao"]) for resposta in gravados] == [(9, "ok"), (None, "ok")]
    # O bacon acabou, e só o x-bacon, que o tem na receita, acaba junto.
    esperado = {"Bacon": (0, "esgotado"), "Batata": (None, "ok"), "Hambúrguer": (None, "ok"), "Pão": (9, "ok"), "X-bacon": (0, "esgotado"), "X-salada": (9, "ok")}
    assert await disponiveis(client, dono) == esperado


async def test_produto_passa_a_ser_controlado_no_primeiro_movimento_mesmo_uma_contagem_com_zero(client, dono):
    refri = (await gravar(client, dono, "produtos")).json()
    assert (await disponiveis(client, dono), await situacoes(client, dono)) == ({"Refrigerante lata": (None, "ok")}, {"Refrigerante lata": (0, "sem_contagem")})

    await lancar(client, dono, "contagens", refri, 0)

    assert (await disponiveis(client, dono), await situacoes(client, dono)) == ({"Refrigerante lata": (0, "esgotado")}, {"Refrigerante lata": (0, "esgotado")})
    await lancar(client, dono, "entradas", refri, 24_000)
    assert (await disponiveis(client, dono), await situacoes(client, dono)) == ({"Refrigerante lata": (24, "ok")}, {"Refrigerante lata": (24_000, "ok")})


async def test_produto_com_movimento_nao_troca_de_unidade_nem_vira_composto_e_o_resto_continua_livre(client, dono):
    queijo, pao = [(await gravar(client, dono, "produtos", nome=nome, unidade="kg")).json() for nome in ("Queijo", "Pão")]
    rota, trocas = f"produtos/{queijo['id']}", ({"unidade": "g"}, {"unidade": "kg", **receita_de((pao, 1000))}, {"unidade": "g", **receita_de((pao, 1000))})
    # Antes do primeiro movimento, as duas trocas são livres, na ida e na volta.
    assert [(await gravar(client, dono, rota, **campos)).status_code for campos in (*trocas, {"nome": "Queijo", "unidade": "kg"})] == [200] * 4
    # O saldo é zero, e mesmo assim já houve movimento.
    await lancar(client, dono, "contagens", queijo, 0)
    antes = await ver(client, dono, "produtos")

    recusas = [await gravar(client, dono, rota, **campos) for campos in trocas]

    assert [(resposta.status_code, resposta.json()) for resposta in recusas] == [(422, RECUSA)] * 3 and await ver(client, dono, "produtos") == antes
    outros = {"nome": "Queijo prato", "unidade": "kg", "preco_centavos": 1, "estoque_minimo": 0, "vendavel": False, "ativo": False, "remocoes": ["sem casca"], "ncm": "04061010"}
    alterado = await gravar(client, dono, rota, **outros)
    assert (alterado.status_code, alterado.json()) == (200, {**queijo, **outros, "disponivel": 0, "situacao": "esgotado"})
    # O pão, que não teve movimento, continua livre.
    assert (await gravar(client, dono, f"produtos/{pao['id']}", unidade="un")).status_code == 200


@pytest.mark.parametrize("vira_composto", [False, True])
async def test_lancamento_ao_mesmo_tempo_que_a_troca_nao_escapa_da_regra(client, dono, vira_composto):
    pao, queijo, presunto = [(await gravar(client, dono, "produtos", nome=nome, unidade="kg")).json() for nome in ("Pão", "Queijo", "Presunto")]
    troca = {"unidade": "kg", **receita_de((pao, 1000))} if vira_composto else {"unidade": "g"}

    # O lançamento chega primeiro: a troca, que começou antes de ele ser gravado, espera e já o encontra no livro.
    lancado, recusada = await em_fila(queijo, lancar(client, dono, "entradas", queijo, 5000), gravar(client, dono, f"produtos/{queijo['id']}", nome="Queijo", **troca))
    # A troca chega primeiro: o lançamento espera e já encontra o produto trocado, que se for composto não o aceita.
    trocada, depois = await em_fila(presunto, gravar(client, dono, f"produtos/{presunto['id']}", nome="Presunto", **troca), lancar(client, dono, "entradas", presunto, 5000))

    assert (lancado.status_code, recusada.status_code, recusada.json()) == (201, 422, RECUSA)
    assert (trocada.status_code, depois.status_code) == (200, 422 if vira_composto else 201)
    assert await disponiveis(client, dono) == {"Pão": (None, "ok"), "Presunto": (None, "ok") if vira_composto else (5, "acabando"), "Queijo": (5, "acabando")}


async def test_movimento_de_outra_loja_nunca_conta_nem_na_lista_nem_ao_gravar_nem_na_troca(client, dono, outra_loja):
    itens = await montar_lanchonete(client, dono)
    arroz = (await gravar(client, outra_loja, "produtos", nome="Arroz")).json()
    await lancar(client, dono, "entradas", itens["pao"], 7000)
    await lancar(client, outra_loja, "entradas", arroz, 9000)
    # Linhas de outra loja com os produtos desta só existiriam por defeito: nem assim somam, controlam ou travam o cadastro.
    for chave, quantidade in (("pao", 50_000), ("bacon", -1000), ("xbacon", 1000)):
        await plantar_movimento(outra_loja, itens[chave], "entrada", quantidade)

    esperado = {"Bacon": (None, "ok"), "Hambúrguer": (None, "ok"), "Pão": (7, "ok"), "X-bacon": (7, "ok")}
    assert await disponiveis(client, dono) == esperado and await disponiveis(client, outra_loja) == {"Arroz": (9, "ok")}
    assert await situacoes(client, dono) == {"Bacon": (0, "sem_contagem"), "Hambúrguer": (0, "sem_contagem"), "Pão": (7000, "ok")}
    pao, bacon = [await gravar(client, dono, f"produtos/{itens[chave]['id']}", nome=itens[chave]["nome"], unidade=unidade) for chave, unidade in (("pao", "un"), ("bacon", "g"))]
    assert [(resposta.status_code, resposta.json()["disponivel"], resposta.json()["situacao"]) for resposta in (pao, bacon)] == [(200, 7, "ok"), (200, None, "ok")]


async def test_a_lista_faz_as_mesmas_consultas_com_um_produto_ou_com_varios_e_com_o_livro_cheio(client, dono, engine):
    await gravar(client, dono, "produtos", nome="Água")
    comandos = anotar_consultas(engine)
    assert len(await ver(client, dono, "produtos")) == 1
    com_um = len(comandos)
    for _ in range(3):
        itens = await montar_lanchonete(client, dono)
        for chave in ("pao", "carne", "bacon"):
            await lancar(client, dono, "entradas", itens[chave], 9000)
    comandos.clear()

    assert len(await ver(client, dono, "produtos")) == 13 and len(comandos) == com_um
