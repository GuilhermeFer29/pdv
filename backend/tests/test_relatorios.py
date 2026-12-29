"""O relatório: três dias de março de 2026 numa lanchonete, com as contas feitas à mão. Dinheiro em centavos, estoque em milésimos.

O x-bacon custa R$ 22,00 e o bacon extra, R$ 5,00; o refrigerante, R$ 7,00; o suco, R$ 10,00. A loja paga R$ 9,00 no x-bacon e, no refrigerante, R$ 3,00 no dia 9 e R$ 4,00 depois. O suco não tem custo.
    dia 9:  10h15 balcão   2 x-bacon com bacon extra e 1 refrigerante  6100, no Pix
            23h59 retirada 1 suco                                      1000, em dinheiro, já no dia 10
    dia 10: 0h00  balcão   3 refrigerantes                             2100, em dinheiro
            19h30 entrega  1 x-bacon e 1 refrigerante, taxa de 750     3650, em débito e crédito; no dia 11, corrigido para crédito
            20h00 balcão   1 x-bacon                                   2200, em dinheiro; no dia 11, cancelado com o lanche feito
            20h30 entrega  1 suco, taxa de 500                         1500, cancelado sem pagar
    dia 11: 10h45 retirada 1 suco e 1 refrigerante                     1700, a receber
"""
from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.models import OrderItem, Perfil
from tests.ajudas import ENDERECO, anotar_consultas, cancelar, criar_acesso, enviar, fechar, gravar, guardado, lancar, montar_lanchonete, pagar, pedir, ver

COM_BACON = {"adicionais": ["Bacon extra"]}
FORMAS = ("dinheiro", "pix", "debito", "credito")
# Um valor que não aparece em nenhum outro campo: achá-lo numa resposta é achar o custo.
CUSTO = 31_415_926


@pytest.fixture
def acertar_relogio(monkeypatch):
    """Para o relógio de tudo o que o sistema grava no dia de março e na hora de Brasília pedidos."""
    return lambda dia, hora: monkeypatch.setattr("app.models.base.datetime", SimpleNamespace(now=lambda _: datetime.fromisoformat(f"2026-03-{dia:02}T{hora}:00-03:00").astimezone(UTC)))


async def relatorio(client, quem, de: str, ate: str | None = None) -> dict:
    resposta = await client.get("/api/relatorios", params={"de": de, "ate": ate or de}, headers=quem.cabecalho)
    assert resposta.status_code == 200, resposta.text
    return resposta.json()


async def vender_itens(client, quem, total: int, *itens: tuple, **campos) -> int:
    criado = await gravar(client, quem, **pedir(total, *itens, **campos))
    assert criado.status_code == 201, criado.text
    return criado.json()["id"]


def dinheiro(**formas: tuple[int, int]) -> dict:
    """O que o relatório diz do dinheiro. Cada forma citada é o recebido e o devolvido; as outras ficam em zero."""
    linhas = [formas.get(forma, (0, 0)) for forma in FORMAS]
    escritas = [{"recebido_centavos": entrou, "devolvido_centavos": saiu, "ficou_centavos": entrou - saiu} for entrou, saiu in (*linhas, tuple(map(sum, zip(*linhas, strict=True))))]
    return {"formas": [{"forma": forma, **linha} for forma, linha in zip(FORMAS, escritas, strict=False)], "recebido": escritas[-1]}


def saiu(nome: str, unidades: int, vendido: int) -> dict:
    return {"nome": nome, "unidades": unidades, "vendido_centavos": vendido}


@pytest.fixture
async def tres_dias(client, dono, acertar_relogio) -> dict[str, dict]:
    """O cenário do alto do arquivo, com um caixa por dia, que só fecha depois da meia-noite. Devolve o cardápio."""
    acertar_relogio(9, "09:00")
    atendente, cardapio = await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id), await montar_lanchonete(client, dono)
    xbacon = (await gravar(client, dono, f"produtos/{cardapio['xbacon']['id']}", **cardapio["xbacon"] | {"custo_centavos": 900})).json()
    refri, suco = [(await gravar(client, dono, "produtos", nome=nome, preco_centavos=preco, custo_centavos=custo)).json() for nome, preco, custo in (("Refrigerante", 700, 300), ("Suco", 1000, None))]
    for chave, quantidade in (("pao", 50_000), ("bacon", 1000)):
        await lancar(client, dono, "contagens", cardapio[chave], quantidade)
    na_casa = {"tipo": "entrega", "cliente_id": (await gravar(client, dono, "clientes")).json()["id"], "endereco": ENDERECO}
    await enviar(client, dono, "caixa/abrir", fundo_centavos=0)
    acertar_relogio(9, "10:15")
    await pagar(client, dono, await vender_itens(client, dono, 6100, (xbacon, 2, COM_BACON), (refri, 1)), ("pix", 6100))
    acertar_relogio(9, "23:59")
    do_fim_do_dia = await vender_itens(client, dono, 1000, (suco, 1), tipo="retirada")
    await lancar(client, dono, "perdas", cardapio["pao"], 2000, motivo="Mofou")
    acertar_relogio(10, "00:00")
    await lancar(client, dono, "perdas", cardapio["pao"], 1000, motivo="Mofou")
    await gravar(client, dono, f"produtos/{refri['id']}", **refri | {"custo_centavos": 400})
    await pagar(client, dono, await vender_itens(client, dono, 2100, (refri, 3)), ("dinheiro", 2100, 5000))
    await pagar(client, dono, do_fim_do_dia, ("dinheiro", 1000))
    await fechar(client, dono)
    acertar_relogio(10, "19:30")
    await enviar(client, dono, "caixa/abrir", fundo_centavos=0)
    entrega = await vender_itens(client, dono, 3650, (xbacon, 1), (refri, 1), **na_casa, taxa_de_entrega_centavos=750)
    acertar_relogio(10, "20:00")
    errado = await vender_itens(client, dono, 2200, (xbacon, 1))
    await pagar(client, dono, errado, ("dinheiro", 2200))
    # Nem o passo de quem marcou pronto nem a sangria são do relatório.
    outros = [await enviar(client, atendente, f"pedidos/{errado}/pronto"), await enviar(client, atendente, "caixa/movimentos", identificador=str(uuid4()), tipo="sangria", valor_centavos=100, motivo="Banco")]
    assert [resposta.status_code for resposta in outros] == [200, 201]
    acertar_relogio(10, "20:30")
    assert (await cancelar(client, atendente, await vender_itens(client, dono, 1500, (suco, 1), **na_casa, taxa_de_entrega_centavos=500))).status_code == 200
    acertar_relogio(10, "23:59")
    await pagar(client, dono, entrega, ("debito", 1900), ("credito", 1750))
    acertar_relogio(11, "00:00")
    assert (await pagar(client, dono, entrega, ("credito", 3650), metodo="PUT")).status_code == 200
    await fechar(client, dono)
    acertar_relogio(11, "10:45")
    await enviar(client, dono, "caixa/abrir", fundo_centavos=5000)
    await vender_itens(client, dono, 1700, (suco, 1), (refri, 1), tipo="retirada")
    assert (await cancelar(client, dono, errado, True, "Veio errado")).status_code == 200
    await fechar(client, dono)
    # O que o cadastro diz hoje não muda a conta do que já foi vendido.
    for produto in (xbacon, refri, suco):
        await gravar(client, dono, f"produtos/{produto['id']}", **produto | {"custo_centavos": 1, "preco_centavos": 1})
    return cardapio | {"xbacon": xbacon, "refri": refri, "suco": suco}


async def test_os_tres_dias_juntos_dao_as_contas_feitas_a_mao(client, dono, tres_dias):
    visto = await relatorio(client, dono, "2026-03-09", "2026-03-11")

    numero = {chave: {"produto_id": produto["id"]} for chave, produto in tres_dias.items()}
    # Igualdade exata: a resposta não traz nada além disto.
    assert visto == {
        # 6100 + 1000 + 2100 + 3650 + 1700, em cinco pedidos. Cancelados, 2200 + 1500: a taxa que valeu é só a da outra entrega.
        "resumo": {"vendido_centavos": 14_550, "pedidos": 5, "medio_centavos": 2910, "a_receber_centavos": 1700, "cancelado_centavos": 3700, "taxas_de_entrega_centavos": 750},
        # O que ficou, 6100 + 3100 + 3650, é o vendido menos o que falta receber.
        **dinheiro(dinheiro=(1000 + 2100 + 2200, 2200), pix=(6100, 0), credito=(3650, 0)),
        "tipos": [{"tipo": tipo, "pedidos": pedidos, "vendido_centavos": vendido} for tipo, pedidos, vendido in (("balcao", 2, 8200), ("retirada", 2, 2700), ("entrega", 1, 3650))],
        "horas": [{"hora": hora, "pedidos": pedidos, "vendido_centavos": vendido} for hora, pedidos, vendido in ((0, 1, 2100), (10, 2, 7800), (19, 1, 3650), (23, 1, 1000))],
        "produtos": [numero["refri"] | saiu("Refrigerante", 6, 4200), numero["xbacon"] | saiu("X-bacon", 3, 6600), numero["suco"] | saiu("Suco", 2, 2000)],
        "adicionais": [saiu("Bacon extra", 2, 1000)],
        # Vendido sem a taxa e sem os sucos: 14.550 - 750 - 2.000. Custo: 3 x-bacon a 900, 1 refrigerante a 300 e 5 a 400.
        "ganho": {"vendido_centavos": 11_800, "custo_centavos": 5000, "ganho_centavos": 6800},
        "sem_custo": ["Suco"],
        "perdas": [numero[chave] | {"nome": nome, "unidade": unidade, "motivo": motivo, "quantidade": quantidade} for chave, nome, unidade, motivo, quantidade in (("bacon", "Bacon", "kg", "Veio errado", 50), ("pao", "Pão", "un", "Mofou", 3000), ("pao", "Pão", "un", "Veio errado", 1000))],
        "cancelamentos": [{"dia": "2026-03-10", "numero": numero_do_dia, "total_centavos": total, "motivo": motivo, "cancelado_por": quem} for numero_do_dia, total, motivo, quem in ((4, 1500, "Desistiu", "atendente Lanchonete A"), (3, 2200, "Veio errado", "dono Lanchonete A"))],
    }
    # Os produtos, 4200 + 6600 + 2000, os adicionais, 1000, e as taxas, 750, somam o vendido.
    assert sum(linha["vendido_centavos"] for linha in visto["produtos"] + visto["adicionais"]) + visto["resumo"]["taxas_de_entrega_centavos"] == visto["resumo"]["vendido_centavos"]


@pytest.mark.parametrize(("dia", "resumo", "formas", "horas", "ganho", "perdas", "cancelados"), [
    # O suco do fim do dia foi vendido no dia 9 e pago no dia 10.
    ("09", (7100, 2, 3550, 0, 0, 0), {"pix": (6100, 0)}, [10, 23], (6100, 2100, 4000), [("Pão", 2000)], []),
    # A correção da entrega, já no dia 11, troca a forma e não o dia em que o dinheiro entrou.
    ("10", (5750, 2, 2875, 0, 3700, 750), {"dinheiro": (5300, 0), "credito": (3650, 0)}, [0, 19], (5000, 2500, 2500), [("Pão", 1000)], [4, 3]),
    # O lanche do dia 10 foi cancelado no dia 11: o dinheiro e o pão saem no 11, e o pedido continua no 10.
    ("11", (1700, 1, 1700, 1700, 0, 0), {"dinheiro": (0, 2200)}, [10], (700, 400, 300), [("Bacon", 50), ("Pão", 1000)], []),
])
async def test_cada_dia_vai_da_meia_noite_a_meia_noite_de_brasilia(client, dono, tres_dias, dia, resumo, formas, horas, ganho, perdas, cancelados):
    visto = await relatorio(client, dono, f"2026-03-{dia}")

    assert tuple(visto["resumo"].values()) == resumo and {campo: visto[campo] for campo in ("formas", "recebido")} == dinheiro(**formas)
    assert [linha["hora"] for linha in visto["horas"]] == horas and tuple(visto["ganho"].values()) == ganho
    assert [(linha["nome"], linha["quantidade"]) for linha in visto["perdas"]] == perdas and [linha["numero"] for linha in visto["cancelamentos"]] == cancelados


async def test_cada_forma_bate_com_a_soma_dos_caixas_fechados_no_mesmo_periodo(client, dono, tres_dias):
    visto, fechados = await relatorio(client, dono, "2026-03-09", "2026-03-11"), await ver(client, dono, "caixas")

    assert len(fechados) == 3
    for linha in visto["formas"]:
        assert [linha["recebido_centavos"], linha["devolvido_centavos"]] == [sum(caixa[f"{prefixo}{linha['forma']}_centavos"] for caixa in fechados) for prefixo in ("", "devolvido_")]


async def test_dia_sem_nada_vem_zerado_e_faz_as_mesmas_consultas_de_um_periodo_cheio(client, dono, tres_dias, engine):
    comandos = anotar_consultas(engine)
    vazio = await relatorio(client, dono, "2026-03-12")
    do_vazio = len(comandos)
    await relatorio(client, dono, "2026-03-09", "2026-03-11")

    assert vazio == {
        "resumo": {"vendido_centavos": 0, "pedidos": 0, "medio_centavos": 0, "a_receber_centavos": 0, "cancelado_centavos": 0, "taxas_de_entrega_centavos": 0}, **dinheiro(), "tipos": [{"tipo": tipo, "pedidos": 0, "vendido_centavos": 0} for tipo in ("balcao", "retirada", "entrega")],
        "horas": [], "produtos": [], "adicionais": [], "ganho": None, "sem_custo": [], "perdas": [], "cancelamentos": [],
    }
    assert len(comandos) == 2 * do_vazio
    # Com poucas linhas o banco já as devolve em ordem: aqui se vê que ela foi pedida.
    assert [sum(comando.endswith(ordem) for comando in comandos) for ordem in ("ORDER BY hora", "DESC, adicional_nome")] == [2, 2]


async def test_o_custo_e_o_do_instante_da_venda_e_o_produto_vale_uma_linha_com_o_ultimo_nome(client, dono, acertar_relogio):
    acertar_relogio(9, "12:00")
    lata = (await gravar(client, dono, "produtos", nome="Lata")).json()
    antes_do_custo = pedir(1400, (lata, 2))
    primeiro = await gravar(client, dono, **antes_do_custo)
    visto = await relatorio(client, dono, "2026-03-09")
    assert (visto["ganho"], visto["sem_custo"]) == (None, ["Lata"])

    await gravar(client, dono, f"produtos/{lata['id']}", **lata | {"nome": "Guaraná", "custo_centavos": 300})
    # Custo zero é um custo, e não a falta dele.
    agua = (await gravar(client, dono, "produtos", nome="Água", preco_centavos=500, custo_centavos=0)).json()
    await vender_itens(client, dono, 1200, (lata, 1), (agua, 1))
    await gravar(client, dono, f"produtos/{lata['id']}", **lata | {"nome": "Outro nome", "custo_centavos": 650})
    # O pedido antigo enviado de novo continua reconhecido, e não ganha o custo de hoje.
    repetido = await gravar(client, dono, **antes_do_custo)

    visto = await relatorio(client, dono, "2026-03-09")
    assert (repetido.status_code, repetido.json()) == (200, primeiro.json()) and [item["custo_centavos"] for item in await guardado(OrderItem)] == [None, 300, 0]
    assert (visto["ganho"], visto["sem_custo"]) == ({"vendido_centavos": 1200, "custo_centavos": 300, "ganho_centavos": 900}, ["Guaraná"])
    assert visto["produtos"] == [{"produto_id": lata["id"]} | saiu("Guaraná", 3, 2100), {"produto_id": agua["id"]} | saiu("Água", 1, 500)]


async def test_o_maior_pedido_cabe_na_conta_e_o_valor_medio_vai_para_o_centavo_mais_perto(client, dono, acertar_relogio):
    acertar_relogio(9, "12:00")
    maior, extras = 99_999_999, [{"nome": nome, "preco_centavos": preco, "ingrediente_id": None, "quantidade": None} for nome, preco in (("Ouro", 99_999_999), ("Bala", 0), ("Alho", 0))]
    caro, troco = [(await gravar(client, dono, "produtos", preco_centavos=preco, custo_centavos=preco, adicionais=extras)).json() for preco in (maior, 1)]
    await vender_itens(client, dono, 199_799_998_002, (caro, 999, {"adicionais": ["Ouro"]}))
    await vender_itens(client, dono, 1, (troco, 1))
    # O mesmo adicional em dois produtos é uma linha só.
    await vender_itens(client, dono, 100_000_000, (troco, 1, {"adicionais": ["Bala", "Ouro", "Alho"]}))

    visto = await relatorio(client, dono, "2026-03-09")

    # A média é 66.633.332.667,67.
    assert tuple(visto["resumo"].values())[:3] == (199_899_998_003, 3, 66_633_332_668)
    assert visto["adicionais"] == [saiu("Ouro", 1000, 99_999_999_000), saiu("Alho", 1, 0), saiu("Bala", 1, 0)] and [linha["vendido_centavos"] for linha in visto["produtos"]] == [99_899_999_001, 2]
    assert visto["ganho"] == {"vendido_centavos": 199_899_998_003, "custo_centavos": 99_899_999_003, "ganho_centavos": 99_999_999_000}


async def test_as_perdas_vem_pelo_nome_do_produto_como_no_dicionario(client, dono, acertar_relogio):
    acertar_relogio(9, "12:00")
    for nome in ("Zebra", "banana", "Água"):
        await lancar(client, dono, "perdas", (await gravar(client, dono, "produtos", nome=nome)).json(), motivo="Venceu")

    assert [linha["nome"] for linha in (await relatorio(client, dono, "2026-03-09"))["perdas"]] == ["Água", "banana", "Zebra"]


async def test_uma_loja_nao_entra_na_conta_da_outra(client, dono, outra_loja, acertar_relogio):
    async def um_dia(quem) -> dict:
        """Uma venda, um cancelamento já pago, uma perda e um caixa: um pouco de cada conta."""
        cardapio = await montar_lanchonete(client, quem)
        await lancar(client, quem, "contagens", cardapio["pao"], 9000)
        await enviar(client, quem, "caixa/abrir", fundo_centavos=0)
        for total, *item in ((5400, cardapio["xbacon"], 2, COM_BACON), (2200, cardapio["xbacon"], 1)):
            pedido = await vender_itens(client, quem, total, tuple(item))
            await pagar(client, quem, pedido, ("pix", total))
        assert (await cancelar(client, quem, pedido, True)).status_code == 200
        return await relatorio(client, quem, "2026-03-09")

    acertar_relogio(9, "12:00")
    da_outra = await um_dia(outra_loja)
    await um_dia(dono)

    minha = await relatorio(client, dono, "2026-03-09")
    assert await relatorio(client, outra_loja, "2026-03-09") == da_outra
    assert (tuple(minha["resumo"].values()), minha["recebido"]["ficou_centavos"], minha["adicionais"]) == ((5400, 1, 5400, 0, 2200, 0), 5400, [saiu("Bacon extra", 2, 1000)])
    assert [len(minha[campo]) for campo in ("horas", "produtos", "sem_custo", "perdas", "cancelamentos")] == [1] * 5 and minha["perdas"][0]["quantidade"] == 1000
    assert minha["cancelamentos"][0]["cancelado_por"] == "dono Lanchonete A"


async def test_so_o_dono_ve_o_relatorio(client, dono):
    outros = [await criar_acesso("Lanchonete A", perfil, dono.loja_id) for perfil in (Perfil.ATENDENTE, Perfil.COZINHA)]

    respostas = [await client.get("/api/relatorios?de=2026-03-09&ate=2026-03-09", headers=cabecalho) for cabecalho in ({}, *[quem.cabecalho for quem in outros])]

    assert [(resposta.status_code, list(resposta.json())) for resposta in respostas] == [(401, ["detail"]), (403, ["detail"]), (403, ["detail"])]


async def test_o_custo_do_item_nao_sai_em_nenhuma_resposta_de_pedido_nem_para_o_dono(client, dono):
    lata, cliente = (await gravar(client, dono, "produtos", custo_centavos=CUSTO)).json(), (await gravar(client, dono, "clientes")).json()["id"]
    pessoas = [dono, *[await criar_acesso("Lanchonete A", perfil, dono.loja_id) for perfil in (Perfil.ATENDENTE, Perfil.COZINHA)]]
    await enviar(client, dono, "caixa/abrir", fundo_centavos=0)

    respostas = [await gravar(client, dono, **pedir(700, (lata, 1), cliente_id=cliente)) for _ in range(2)]
    respostas += [await client.get(f"/api/{rota}", headers=quem.cabecalho) for quem in pessoas for rota in ("pedidos", "pedidos/1", "pedidos/a-receber", f"clientes/{cliente}/pedidos", "fila")]
    respostas += [await pagar(client, dono, 1, ("pix", 700)), await enviar(client, dono, "pedidos/1/pronto"), await cancelar(client, dono, 1)]

    assert [item["custo_centavos"] for item in await guardado(OrderItem)] == [CUSTO] * 2 and {resposta.status_code for resposta in respostas} == {200, 201, 403}
    assert not [resposta.url for resposta in respostas if "custo" in resposta.text or str(CUSTO) in resposta.text]


@pytest.mark.parametrize(("de", "ate", "motivo"), [
    ("2026-03-10", "2026-03-09", "A data final vem antes da inicial. Troque as datas e veja de novo"),
    ("2025-01-01", "2026-01-02", "O relatório vai até 366 dias de cada vez. Escolha um período menor"),
    ("2026-02-31", "2026-03-01", None), ("ontem", "2026-03-01", None), ("1772323200", "2026-03-01", None), ("2026-03-01", "2026-03-01T00:00:00", None), ("2026-03-01", None, None), (None, "2026-03-01", None),
])
async def test_recusa_o_periodo_que_nao_existe_ou_passa_de_um_ano(client, dono, de, ate, motivo):
    recusa = await client.get("/api/relatorios", params={campo: valor for campo, valor in (("de", de), ("ate", ate)) if valor}, headers=dono.cabecalho)

    assert recusa.status_code == 422 and (recusa.json()["detail"] == motivo if motivo else recusa.json()["detail"][0]["loc"][0] == "query")


async def test_aceita_o_ano_de_366_dias_e_as_datas_dos_extremos(client, dono):
    for de, ate in (("2024-01-01", "2024-12-31"), ("0001-01-01", "0001-01-01"), ("9999-12-31", "9999-12-31")):
        assert (await relatorio(client, dono, de, ate))["resumo"]["pedidos"] == 0
