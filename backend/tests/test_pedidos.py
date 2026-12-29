"""Pedidos de balcão e de retirada. Na lanchonete dos testes, o x-bacon custa R$ 22,00 e tem a observação pronta "sem cebola"; o refrigerante custa R$ 7,00."""
import time
from datetime import datetime

import pytest

from app.models import Perfil
from tests.ajudas import FALTA, ao_mesmo_tempo, criar_acesso, em_fila, gravar, montar_lanchonete, pedir, ver

TOTAL_ERRADO = "O total mudou. Confirme o valor certo com o cliente"
# Cada campo e o que ele recusa. O texto pessoal nunca volta na resposta.
RECUSADOS = {
    "identificador": ("", "x", 7, None, FALTA), "tipo": ("", "mesa", None, FALTA), "nome": ("Zefa" * 31, "Zefa\x00", "Zefa\ud800", 7, None), "mesa": ("Zefa " * 5, "Zefa\x00", 4, True),
    "total_centavos": (-1, 700.0, "700", True, None, FALTA), "itens": ([], [{}], {}, None, FALTA),
}
ITENS_RECUSADOS = {
    "produto_id": ("1", 1.0, True, None), "unidades": (0, -1, 1000, 1.0, "1", True, None), "remocoes": ("sem cebola", ["x"] * 21, [7], None), "observacao": ("Zefa" * 36, "Zefa\x00", 7, None),
}


@pytest.fixture
def acertar_relogio(monkeypatch):
    """Para o relógio da regra na hora pedida, em UTC, com o servidor no fuso de Tóquio."""
    with monkeypatch.context() as servidor:
        servidor.setenv("TZ", "Asia/Tokyo")
        time.tzset()
        yield lambda hora: servidor.setattr("app.services.pedidos.agora", lambda: datetime.fromisoformat(hora))
    time.tzset()


@pytest.fixture
async def cardapio(client, dono) -> dict[str, dict]:
    return await montar_lanchonete(client, dono) | {"refri": (await gravar(client, dono, "produtos")).json()}


async def conferir_que_o_proximo_e(client, quem, produto: dict, numero: int) -> None:
    """O que foi recusado ou repetido não criou pedido nem gastou número."""
    proximo = await gravar(client, quem, **pedir(produto["preco_centavos"], (produto, 1)))
    assert (proximo.status_code, proximo.json()["id"], proximo.json()["numero"]) == (201, numero, numero)


@pytest.mark.parametrize("perfil", [Perfil.DONO, Perfil.ATENDENTE])
async def test_dono_e_atendente_registram_e_veem_o_pedido_inteiro(client, dono, cardapio, acertar_relogio, perfil):
    quem = dono if perfil is Perfil.DONO else await criar_acesso("Lanchonete A", perfil, dono.loja_id)
    acertar_relogio("2026-03-10T15:00:00Z")
    # O mesmo produto entra em dois itens. O preço e a loja não podem ser enviados.
    itens = [(cardapio["xbacon"], 2, {"remocoes": ["sem cebola"], "observacao": " bem passado "}), (cardapio["refri"], 3), (cardapio["xbacon"], 1)]
    intrusos = [pedir(8700, *itens, loja_id=999), pedir(8700, itens[0], (cardapio["refri"], 3, {"preco_centavos": 1}), itens[2])]
    assert [(await gravar(client, quem, **enviado)).status_code for enviado in intrusos] == [422, 422]

    criado = await gravar(client, quem, **pedir(8700, *itens, tipo="retirada", nome=" Ana "))

    vazio = {"remocoes": [], "observacao": ""}
    xbacon, refri = [{"produto_id": cardapio[chave]["id"], "nome": nome, "preco_centavos": preco, "adicionais": []} for chave, nome, preco in (("xbacon", "X-bacon", 2200), ("refri", "Refrigerante lata", 700))]
    # Igualdade exata: a resposta não traz nenhum campo a mais, como a loja.
    assert (criado.status_code, criado.json()) == (201, {
        "id": 1, "numero": 1, "dia": "2026-03-10", "tipo": "retirada", "nome": "Ana", "mesa": None, "cliente_id": None, "telefone": None, "endereco": None, "preparo": "na_fila", "pagamento": "a_receber", "taxa_de_entrega_centavos": 0, "total_centavos": 8700,
        "criado_em": "2026-03-10T15:00:00Z", "registrado_por": f"{perfil.value} Lanchonete A",
        "itens": [{**xbacon, "unidades": 2, "total_centavos": 4400, "remocoes": ["sem cebola"], "observacao": "bem passado"}, {**refri, "unidades": 3, "total_centavos": 2100, **vazio}, {**xbacon, "unidades": 1, "total_centavos": 2200, **vazio}],
        "pagamentos": [], "cancelamento": None,
    })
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


async def test_mudar_o_cardapio_nao_altera_pedido_antigo_e_o_reenvio_devolve_o_mesmo(client, dono, cardapio):
    atendente = await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id)
    enviado = pedir(700, (cardapio["refri"], 1, {"observacao": "gelado"}))
    criado = await gravar(client, dono, **enviado)
    await gravar(client, dono, f"produtos/{cardapio['refri']['id']}", nome="Suco", preco_centavos=900, ativo=False, vendavel=False)

    # Também quando outra pessoa reenvia, com o mesmo conteúdo escrito de outro jeito.
    repetidos = [await gravar(client, quem, **enviado, nome="  ") for quem in (dono, atendente)]

    assert [(resposta.status_code, resposta.json()) for resposta in repetidos] == [(200, criado.json())] * 2
    assert await ver(client, dono, "pedidos/1") == criado.json()
    await conferir_que_o_proximo_e(client, dono, cardapio["xbacon"], 2)


async def test_mesmo_identificador_com_conteudo_diferente_e_recusado(client, dono, cardapio):
    xbacon, refri = (cardapio["xbacon"], 1), (cardapio["refri"], 1)
    criado = await gravar(client, dono, **(enviado := pedir(2900, xbacon, refri, nome="Zefa", mesa="4")))
    listas = [(xbacon, (cardapio["refri"], 2)), (refri, xbacon), (xbacon,), ((*xbacon, {"remocoes": ["sem cebola"]}), refri), ((*xbacon, {"observacao": "Zefa"}), refri)]
    outros = [*[{"itens": pedir(0, *itens)["itens"]} for itens in listas], {"nome": "Zefa Lima"}, {"mesa": "5"}, {"mesa": None}, {"tipo": "retirada", "mesa": None}, {"total_centavos": 2901}]

    recusas = [await gravar(client, dono, **enviado | outro) for outro in outros]

    assert [(resposta.status_code, resposta.json()) for resposta in recusas] == [(409, {"detail": "Esse identificador já é de outro pedido"})] * len(outros)
    assert await ver(client, dono, "pedidos/1") == criado.json()
    await conferir_que_o_proximo_e(client, dono, cardapio["refri"], 2)


async def test_o_mesmo_pedido_enviado_duas_vezes_ao_mesmo_tempo_cria_um_so(client, dono, cardapio):
    repetido, criado = sorted(await ao_mesmo_tempo(client, dono, *[pedir(700, (cardapio["refri"], 1))] * 2), key=lambda resposta: resposta.status_code)

    assert (repetido.status_code, criado.status_code, repetido.json()) == (200, 201, criado.json())
    await conferir_que_o_proximo_e(client, dono, cardapio["refri"], 2)


async def test_dez_pedidos_ao_mesmo_tempo_recebem_de_um_a_dez_mesmo_com_recusas_no_meio(client, dono):
    # Um produto para cada pedido: com o mesmo, a trava do produto já os poria em fila, e a do número ficaria sem prova.
    produtos = [(await gravar(client, dono, "produtos")).json() for _ in range(13)]
    respostas = await ao_mesmo_tempo(client, dono, *[pedir(1 if posicao % 5 == 2 else 700, (produto, 1)) for posicao, produto in enumerate(produtos)])

    assert sorted(resposta.json()["numero"] for resposta in respostas if resposta.status_code == 201) == list(range(1, 11))
    assert [resposta.status_code for resposta in respostas].count(409) == 3


async def test_a_contagem_recomeca_a_meia_noite_de_brasilia_e_cada_loja_tem_a_sua(client, dono, outra_loja, cardapio, acertar_relogio):
    arroz, enviado = (await gravar(client, outra_loja, "produtos")).json(), pedir(700, (cardapio["refri"], 1))
    # Meia-noite em Brasília é 3 horas em UTC: às 21h de Brasília o dia ainda é o mesmo.
    for hora, dia, numero in (("10T23:59:59", 10, 1), ("11T00:00:00", 10, 2), ("11T02:59:59.999999", 10, 3), ("11T03:00:00", 11, 1), ("11T14:00:00", 11, 2)):
        acertar_relogio(f"2026-03-{hora}Z")
        criado = (await gravar(client, dono, **(enviado if hora == "10T23:59:59" else pedir(700, (cardapio["refri"], 1))))).json()
        assert (criado["dia"], criado["numero"]) == (f"2026-03-{dia}", numero), hora
    # O primeiro, reenviado no dia seguinte, continua com o dia e o número dele.
    repetido, dela = (await gravar(client, dono, **enviado)).json(), (await gravar(client, outra_loja, **pedir(700, (arroz, 1)))).json()
    assert [(pedido["dia"], pedido["numero"]) for pedido in (repetido, dela)] == [("2026-03-10", 1), ("2026-03-11", 1)]


async def test_so_entra_produto_a_venda_com_observacao_que_ele_tem_e_a_recusa_diz_qual_produto(client, dono, cardapio):
    parado = (await gravar(client, dono, "produtos", nome="Suco", ativo=False)).json()
    casos = [((cardapio["pao"], 1), "Pão não está à venda"), ((parado, 1), "Suco não está à venda"), ((cardapio["refri"], 1, {"remocoes": ["sem cebola"]}), "Refrigerante lata não tem essa observação pronta")]

    for errado, recusa in casos:
        resposta = await gravar(client, dono, **pedir(2900, (cardapio["xbacon"], 1, {"remocoes": ["sem cebola"]}), errado))
        assert (resposta.status_code, resposta.json()) == (422, {"detail": recusa})
    entrega = await gravar(client, dono, **pedir(700, (cardapio["refri"], 1), tipo="entrega"))
    assert (entrega.status_code, entrega.json()) == (422, {"detail": "Entrega precisa de cliente e endereço"})
    await conferir_que_o_proximo_e(client, dono, cardapio["refri"], 1)


async def test_balcao_aceita_nome_e_mesa_retirada_so_o_nome_e_os_dois_podem_faltar(client, dono, cardapio):
    refri = (cardapio["refri"], 1)
    aceitos = [({"nome": "Ana", "mesa": " Varanda 2 "}, ("Ana", "Varanda 2")), ({"mesa": f" {'x' * 20} "}, ("", "x" * 20)), ({"nome": "Ana"}, ("Ana", None)), ({"mesa": None}, ("", None)), ({"tipo": "retirada", "nome": "Ana"}, ("Ana", None)), ({"tipo": "retirada"}, ("", None))]

    for campos, esperado in aceitos:
        enviado = pedir(700, refri, **campos)
        criado, repetido = [await gravar(client, dono, **enviado) for _ in range(2)]
        assert (criado.status_code, criado.json()["nome"], criado.json()["mesa"]) == (201, *esperado), campos
        assert (repetido.status_code, repetido.json()) == (200, criado.json()) and await ver(client, dono, f"pedidos/{criado.json()['id']}") == criado.json()
    recusa = await gravar(client, dono, **pedir(700, refri, tipo="retirada", mesa="4"))
    assert (recusa.status_code, recusa.json()) == (422, {"detail": "Mesa é só para pedido de balcão"})
    await conferir_que_o_proximo_e(client, dono, cardapio["refri"], len(aceitos) + 1)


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
    enviado = pedir(700, (cardapio["refri"], 1), nome="Zefa")
    assert (await gravar(client, dono, **enviado)).status_code == 201
    arroz = (await gravar(client, outra_loja, "produtos", nome="Arroz")).json()

    # O de outra loja recebe a mesma resposta do que não existe, ou de um número que nem cabe no banco.
    for numero in (1, 999_999, 0, -1, 2**31, 10**30):
        visto = await client.get(f"/api/pedidos/{numero}", headers=outra_loja.cabecalho)
        assert (visto.status_code, visto.json()) == (404, {"detail": "Pedido não encontrado"}), numero
        resposta = await gravar(client, outra_loja, **pedir(1400, (arroz, 1), ({"id": cardapio["refri"]["id"] if numero == 1 else numero}, 1)))
        assert (resposta.status_code, resposta.json()) == (404, {"detail": "O produto do item 2 não foi encontrado"}), numero
    # O identificador que a primeira loja já usou é livre para a outra, e não conta nada sobre o pedido dela.
    dela = await gravar(client, outra_loja, **pedir(700, (arroz, 1), identificador=enviado["identificador"]))
    assert (dela.status_code, dela.json()["numero"], dela.json()["nome"], dela.json()["itens"][0]["nome"]) == (201, 1, "", "Arroz")
