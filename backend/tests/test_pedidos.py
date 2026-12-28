"""Pedidos de balcão e de retirada. Na lanchonete dos testes, o x-bacon custa R$ 22,00 e tem a observação pronta "sem cebola"; o refrigerante custa R$ 7,00."""
from datetime import UTC, datetime

import pytest

from app.models import Perfil
from tests.ajudas import FALTA, conferir_que_o_proximo_e, criar_acesso, em_fila, gravar, montar_lanchonete, pedir, ver

TOTAL_ERRADO = "O total mudou. Confirme o valor certo com o cliente"
# Cada campo e o que ele recusa. O texto pessoal nunca volta na resposta.
RECUSADOS = {
    "tipo": ("", "mesa", None, FALTA), "nome": ("Zefa" * 31, "Zefa\x00", "Zefa\ud800", 7, None),
    "total_centavos": (-1, 700.0, "700", True, None, FALTA), "itens": ([], [{}], {}, None, FALTA),
}
ITENS_RECUSADOS = {
    "produto_id": ("1", 1.0, True, None), "unidades": (0, -1, 1000, 1.0, "1", True, None), "remocoes": ("sem cebola", ["x"] * 21, [7], None), "observacao": ("Zefa" * 36, "Zefa\x00", 7, None),
}


@pytest.fixture
async def cardapio(client, dono) -> dict[str, dict]:
    return await montar_lanchonete(client, dono) | {"refri": (await gravar(client, dono, "produtos")).json()}


@pytest.mark.parametrize("perfil", [Perfil.DONO, Perfil.ATENDENTE])
async def test_dono_e_atendente_registram_e_veem_o_pedido_inteiro(client, dono, cardapio, perfil):
    quem = dono if perfil is Perfil.DONO else await criar_acesso("Lanchonete A", perfil, dono.loja_id)
    # O mesmo produto entra em dois itens. O preço e a loja enviados não valem.
    itens = [(cardapio["xbacon"], 2, {"remocoes": ["sem cebola"], "observacao": " bem passado "}), (cardapio["refri"], 3, {"preco_centavos": 1}), (cardapio["xbacon"], 1)]

    antes = datetime.now(UTC)
    criado = await gravar(client, quem, **pedir(8700, *itens, tipo="retirada", nome=" Ana ", loja_id=999))

    vazio = {"remocoes": [], "observacao": ""}
    xbacon, refri = {"nome": "X-bacon", "preco_centavos": 2200}, {"nome": "Refrigerante lata", "preco_centavos": 700}
    # Igualdade exata: a resposta não traz nenhum campo a mais, como a loja.
    assert (criado.status_code, criado.json()) == (201, {
        "id": 1, "tipo": "retirada", "nome": "Ana", "preparo": "na_fila", "pagamento": "a_receber", "total_centavos": 8700,
        "criado_em": criado.json()["criado_em"], "registrado_por": f"{perfil.value} Lanchonete A",
        "itens": [{**xbacon, "unidades": 2, "total_centavos": 4400, "remocoes": ["sem cebola"], "observacao": "bem passado"}, {**refri, "unidades": 3, "total_centavos": 2100, **vazio}, {**xbacon, "unidades": 1, "total_centavos": 2200, **vazio}],
    })
    assert antes <= datetime.fromisoformat(criado.json()["criado_em"]) <= datetime.now(UTC)
    assert await ver(client, quem, "pedidos/1") == criado.json()


async def test_cozinha_e_quem_nao_entrou_nao_registram_nem_veem(client, dono, cardapio):
    await conferir_que_o_proximo_e(client, dono, cardapio["refri"], 1)
    cozinha = await criar_acesso("Lanchonete A", Perfil.COZINHA, dono.loja_id)

    for cabecalho, recusa in ((cozinha.cabecalho, 403), ({}, 401)):
        respostas = [await client.post("/api/pedidos", json=pedir(700, (cardapio["refri"], 1)), headers=cabecalho), await client.get("/api/pedidos/1", headers=cabecalho)]
        assert [resposta.status_code for resposta in respostas] == [recusa] * 2
    await conferir_que_o_proximo_e(client, dono, cardapio["refri"], 2)


@pytest.mark.parametrize("enviado", [0, 2899, 2901, 10**30])
async def test_total_diferente_do_calculado_nao_entra_e_a_resposta_traz_o_certo(client, dono, cardapio, enviado):
    recusa = await gravar(client, dono, **pedir(enviado, (cardapio["xbacon"], 1), (cardapio["refri"], 1)))

    assert (recusa.status_code, recusa.json()) == (409, {"detail": TOTAL_ERRADO, "total_centavos": 2900})
    await conferir_que_o_proximo_e(client, dono, cardapio["refri"], 1)


async def test_preco_trocado_ao_mesmo_tempo_ou_vale_para_o_pedido_ou_espera_ele_entrar(client, dono, cardapio):
    refri, extra = cardapio["refri"], {"nome": "Gelo", "preco_centavos": 0}
    trocas = [gravar(client, dono, f"produtos/{refri['id']}", preco_centavos=preco, adicionais=[extra]) for preco in (800, 900)]

    trocado, recusado = await em_fila(refri, trocas[0], gravar(client, dono, **pedir(700, (refri, 1))))
    aceito, depois = await em_fila(refri, gravar(client, dono, **pedir(800, (refri, 1))), trocas[1])

    assert (trocado.status_code, recusado.status_code, recusado.json()["total_centavos"]) == (200, 409, 800)
    assert (aceito.status_code, aceito.json()["total_centavos"], depois.json()["preco_centavos"]) == (201, 800, 900)


async def test_mudar_o_cardapio_nao_altera_pedido_antigo(client, dono, cardapio):
    criado = await gravar(client, dono, **pedir(700, (cardapio["refri"], 1)))
    await gravar(client, dono, f"produtos/{cardapio['refri']['id']}", nome="Suco", preco_centavos=900, ativo=False, vendavel=False)

    assert (criado.status_code, await ver(client, dono, "pedidos/1")) == (201, criado.json())


async def test_so_entra_produto_a_venda_com_observacao_que_ele_tem_e_a_recusa_diz_qual_produto(client, dono, cardapio):
    parado = (await gravar(client, dono, "produtos", nome="Suco", ativo=False)).json()
    casos = [((cardapio["pao"], 1), "Pão não está à venda"), ((parado, 1), "Suco não está à venda"), ((cardapio["refri"], 1, {"remocoes": ["sem cebola"]}), "Refrigerante lata não tem essa observação pronta")]

    for errado, recusa in casos:
        resposta = await gravar(client, dono, **pedir(2900, (cardapio["xbacon"], 1, {"remocoes": ["sem cebola"]}), errado))
        assert (resposta.status_code, resposta.json()) == (422, {"detail": recusa})
    entrega = await gravar(client, dono, **pedir(700, (cardapio["refri"], 1), tipo="entrega"))
    assert (entrega.status_code, entrega.json()) == (422, {"detail": "Entrega precisa de cliente e endereço"})
    await conferir_que_o_proximo_e(client, dono, cardapio["refri"], 1)


async def test_nome_cabe_no_balcao_e_na_retirada_e_pode_faltar(client, dono, cardapio):
    for tipo in ("balcao", "retirada"):
        criados = [await gravar(client, dono, **pedir(700, (cardapio["refri"], 1), tipo=tipo, **campos)) for campos in ({"nome": " Ana "}, {"nome": " "}, {})]
        assert [(resposta.status_code, resposta.json()["tipo"], resposta.json()["nome"]) for resposta in criados] == [(201, tipo, nome) for nome in ("Ana", "", "")]


async def test_recusa_pedido_fora_do_formato_sem_repetir_o_que_foi_enviado(client, dono, cardapio):
    refri = cardapio["refri"]
    errados = [{campo: valor} for campo, valores in RECUSADOS.items() for valor in valores] + [{"itens": pedir(0, *[(refri, 1)] * 51)["itens"], "total_centavos": 35_700}]
    errados += [{"itens": pedir(0, (refri, 1, {campo: valor}))["itens"]} for campo, valores in ITENS_RECUSADOS.items() for valor in valores]

    for errado in errados:
        resposta = await gravar(client, dono, **pedir(700, (refri, 1)) | errado)
        assert resposta.status_code == 422 and "Zefa" not in resposta.text, errado
    await conferir_que_o_proximo_e(client, dono, refri, 1)


async def test_pedido_vai_ate_cinquenta_itens_no_maior_preco_na_ordem_enviada(client, dono):
    caro = (await gravar(client, dono, "produtos", preco_centavos=99_999_999, remocoes=["sem gelo"])).json()
    itens = [(caro, 999, {"remocoes": ["sem gelo"], "observacao": f"{numero:02}".ljust(140, "x")}) for numero in range(50)]

    criado = await gravar(client, dono, **pedir(4_994_999_950_050, *itens, nome="x" * 120))

    assert (criado.status_code, criado.json()["total_centavos"], criado.json()["nome"]) == (201, 4_994_999_950_050, "x" * 120)
    assert [item["observacao"] for item in criado.json()["itens"]] == [campos["observacao"] for _, _, campos in itens]
    assert await ver(client, dono, "pedidos/1") == criado.json()


async def test_pedido_e_produto_de_uma_loja_nao_existem_para_a_outra(client, dono, outra_loja, cardapio):
    assert (await gravar(client, dono, **pedir(700, (cardapio["refri"], 1), nome="Zefa"))).status_code == 201
    arroz = (await gravar(client, outra_loja, "produtos", nome="Arroz")).json()

    # O de outra loja recebe a mesma resposta do que não existe, ou de um número que nem cabe no banco.
    for numero in (1, 999_999, 0, -1, 2**31, 10**30):
        visto = await client.get(f"/api/pedidos/{numero}", headers=outra_loja.cabecalho)
        assert (visto.status_code, visto.json()) == (404, {"detail": "Pedido não encontrado"}), numero
        resposta = await gravar(client, outra_loja, **pedir(1400, (arroz, 1), ({"id": cardapio["refri"]["id"] if numero == 1 else numero}, 1)))
        assert (resposta.status_code, resposta.json()) == (404, {"detail": "O produto do item 2 não foi encontrado"}), numero
    # Com produto dela, a outra loja registra, e a primeira também não vê.
    dela = (await gravar(client, outra_loja, **pedir(700, (arroz, 1)))).json()
    assert await ver(client, outra_loja, f"pedidos/{dela['id']}") == dela and dela["itens"][0]["nome"] == "Arroz"
    assert (await client.get(f"/api/pedidos/{dela['id']}", headers=dono.cabecalho)).status_code == 404
