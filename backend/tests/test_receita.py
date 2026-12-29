"""Produto composto, com receita e adicionais. A lanchonete dos testes tem pão, hambúrguer e bacon como ingredientes do x-bacon, que tem o "bacon extra"."""
import pytest

from app.models import Perfil
from tests.ajudas import FALTA, PRODUTO, anotar_consultas, ao_mesmo_tempo, como_ve, criar_acesso, gravar, montar_lanchonete, ver

COMPOSTO = {"tipo": "composto", "controla_estoque": False}


def item(produto: dict, quantidade: int = 1000) -> dict:
    return {"ingrediente_id": produto["id"], "quantidade": quantidade}


def extra(produto: dict | None = None, **campos) -> dict:
    """Um adicional de R$ 5,00. Com produto, gasta 50 milésimos dele; sem produto, não gasta estoque."""
    return {"nome": "Extra", "preco_centavos": 500, "ingrediente_id": produto and produto["id"], "quantidade": produto and 50, **campos}


# Cada regra: a recusa, o produto alterado, se ela também vale ao criar e o que é enviado. A batata tem um adicional de cheddar e não é ingrediente de ninguém.
REGRAS = [
    ("Produto vendido por unidade não tem receita", "batata", True, lambda i: {"receita": [item(i["pao"])]}),
    ("Produto composto precisa de pelo menos um ingrediente", "batata", True, lambda i: {"tipo": "composto"}),
    ("O mesmo ingrediente não aparece duas vezes na receita", "batata", True, lambda i: {"tipo": "composto", "receita": [item(i["pao"]), item(i["carne"]), item(i["pao"], 500)]}),
    ("No adicional, ingrediente e quantidade vêm juntos: os dois ou nenhum", "batata", True, lambda i: {"adicionais": [extra(i["bacon"], quantidade=None)]}),
    ("No adicional, ingrediente e quantidade vêm juntos: os dois ou nenhum", "batata", True, lambda i: {"adicionais": [extra(), extra(quantidade=50)]}),
    ("Um produto não é ingrediente dele mesmo", "xbacon", False, lambda i: {"tipo": "composto", "receita": [item(i["pao"]), item(i["xbacon"])]}),
    ("Um produto não é ingrediente dele mesmo", "batata", False, lambda i: {"adicionais": [extra(i["batata"])]}),
    ("Produto composto não é ingrediente de outro produto", "batata", True, lambda i: {"tipo": "composto", "receita": [item(i["pao"]), item(i["xbacon"])]}),
    ("Produto composto não é ingrediente de outro produto", "batata", True, lambda i: {"adicionais": [extra(i["xbacon"])]}),
    # O pão é ingrediente numa receita; o cheddar, só num adicional.
    ("Produto que já é ingrediente de outro não pode virar composto", "pao", False, lambda i: {"tipo": "composto", "receita": [item(i["carne"])]}),
    ("Produto que já é ingrediente de outro não pode virar composto", "cheddar", False, lambda i: {"tipo": "composto", "receita": [item(i["carne"])]}),
]
# Um campo trocado num item de receita ou num adicional que, sem a troca, seria aceito.
ITENS_RECUSADOS = {
    "receita": {"ingrediente_id": ("1", 1.5, True, None, FALTA), "quantidade": (0, -1, 1_000_000_000, 1.5, 1000.0, "1000", True, None, FALTA)},
    "adicionais": {
        "nome": ("", "   ", "x" * 61, "Extra\x00", "Extra\ud800", 7, None, FALTA), "preco_centavos": (-1, 100_000_000, 7.5, 500.0, "500", True, None, FALTA),
        "ingrediente_id": ("1", 1.5, True), "quantidade": (0, -1, 1_000_000_000, 1.5, 50.0, "50", True),
    },
}


@pytest.mark.parametrize("perfil", list(Perfil))
async def test_composto_guarda_a_receita_e_os_adicionais_nao_controla_estoque_e_qualquer_perfil_ve(client, dono, perfil):
    itens = await montar_lanchonete(client, dono)
    quem = dono if perfil is Perfil.DONO else await criar_acesso("Lanchonete A", perfil, dono.loja_id)
    receita = [item(itens["pao"]), item(itens["carne"]), item(itens["bacon"], 50)]
    xbacon = {"nome": "X-bacon", "preco_centavos": 2200, "remocoes": ["sem cebola"], "receita": receita, "adicionais": [extra(itens["bacon"], nome="Bacon extra")]}

    # Igualdade exata, sem campo a mais. O composto não tem prateleira própria, mesmo enviado com `controla_estoque` ligado; o ingrediente tem.
    assert itens["xbacon"] == {"id": itens["xbacon"]["id"], **PRODUTO, **xbacon, **COMPOSTO}
    assert itens["bacon"] == {"id": itens["bacon"]["id"], **PRODUTO, "nome": "Bacon", "unidade": "kg", "vendavel": False}
    assert await ver(client, quem, "produtos") == como_ve(perfil, *[itens[chave] for chave in ("bacon", "carne", "pao", "xbacon")])


@pytest.mark.parametrize("perfil", [Perfil.ATENDENTE, Perfil.COZINHA])
async def test_atendente_e_cozinha_nao_trocam_a_receita_nem_os_adicionais(client, dono, perfil):
    itens = await montar_lanchonete(client, dono)
    quem = await criar_acesso("Lanchonete A", perfil, dono.loja_id)

    recusas = [await gravar(client, quem, rota, tipo="composto", receita=[item(itens["pao"])], adicionais=[extra()]) for rota in ("produtos", f"produtos/{itens['xbacon']['id']}")]

    assert [resposta.status_code for resposta in recusas] == [403, 403]
    assert await ver(client, quem, "produtos") == como_ve(perfil, *[itens[chave] for chave in ("bacon", "carne", "pao", "xbacon")])


@pytest.mark.parametrize(("recusa", "alvo", "ao_criar", "campos"), REGRAS)
async def test_cada_regra_da_receita_e_dos_adicionais_recusa_ao_criar_e_ao_alterar_sem_gravar_nada(client, dono, recusa, alvo, ao_criar, campos):
    itens = await montar_lanchonete(client, dono)
    itens["cheddar"] = (await gravar(client, dono, "produtos", nome="Cheddar", unidade="kg", vendavel=False)).json()
    itens["batata"] = (await gravar(client, dono, "produtos", nome="Batata frita", adicionais=[extra(itens["cheddar"])])).json()
    antes = await ver(client, dono, "produtos")

    rotas = ["produtos"] * ao_criar + [f"produtos/{itens[alvo]['id']}"]
    recusas = [await gravar(client, dono, rota, **campos(itens)) for rota in rotas]

    assert [(resposta.status_code, resposta.json()) for resposta in recusas] == [(422, {"detail": recusa})] * len(rotas)
    assert await ver(client, dono, "produtos") == antes


@pytest.mark.parametrize(("lista", "campo", "valor"), [(lista, campo, valor) for lista, campos in ITENS_RECUSADOS.items() for campo, valores in campos.items() for valor in valores])
async def test_recusa_item_de_receita_ou_adicional_fora_do_formato_ao_criar_e_ao_alterar(client, dono, lista, campo, valor):
    itens = await montar_lanchonete(client, dono)
    aceito = {"tipo": "composto", "receita": [item(itens["pao"])], "adicionais": [extra(itens["bacon"])]}
    errado = {chave: conteudo for chave, conteudo in (aceito[lista][0] | {campo: valor}).items() if conteudo is not FALTA}

    recusas = [await gravar(client, dono, rota, **aceito | {lista: [errado]}) for rota in ("produtos", f"produtos/{itens['xbacon']['id']}")]

    assert [resposta.status_code for resposta in recusas] == [422, 422]
    assert await ver(client, dono, "produtos") == [itens[chave] for chave in ("bacon", "carne", "pao", "xbacon")]


async def test_receita_e_adicionais_vao_ate_quarenta_nos_limites_e_a_lista_faz_as_mesmas_consultas_vazia_ou_cheia(client, dono, engine):
    comandos = anotar_consultas(engine)
    assert await ver(client, dono, "produtos") == [] and len(comandos) == 4
    ingredientes = [(await gravar(client, dono, "produtos", nome=f"Ingrediente {numero:02}", vendavel=False)).json() for numero in range(41)]
    # Do último ingrediente para o primeiro: a receita volta na ordem enviada, não na ordem dos números.
    receita = [item(ingrediente, 999_999_999 if posicao else 1) for posicao, ingrediente in enumerate(reversed(ingredientes))]
    adicionais = [extra(ingredientes[0], nome="x" * 60, preco_centavos=99_999_999, quantidade=999_999_999), extra(preco_centavos=0), *[extra(nome=f"Extra {numero}") for numero in range(39)]]
    cheio = {"nome": "Tudo", "receita": receita[:40], "adicionais": adicionais[:40]}

    criado = await gravar(client, dono, "produtos", **cheio | {"tipo": "composto", "adicionais": [adicional | {"nome": f"  {adicional['nome']} "} for adicional in adicionais[:40]]})
    demais = [await gravar(client, dono, "produtos", **cheio | {"tipo": "composto", lista: inteira}) for lista, inteira in (("receita", receita), ("adicionais", adicionais))]

    assert (criado.status_code, criado.json()) == (201, {"id": criado.json()["id"], **PRODUTO, **cheio, **COMPOSTO})
    assert [resposta.status_code for resposta in demais] == [422, 422]
    comandos.clear()
    # Quem chama, os produtos, as receitas e os adicionais: quatro consultas, tenha a loja nenhum produto ou quarenta e dois.
    assert await ver(client, dono, "produtos") == [*ingredientes, criado.json()] and len(comandos) == 4


async def test_alterar_troca_a_receita_e_os_adicionais_inteiros_e_o_composto_volta_a_ser_vendido_por_unidade(client, dono):
    itens = await montar_lanchonete(client, dono)
    rota = f"produtos/{itens['xbacon']['id']}"
    duplo = {"nome": "X-duplo", "receita": [item(itens["carne"], 2000), item(itens["pao"])], "adicionais": [extra(nome="Maionese", preco_centavos=0), extra(itens["carne"])]}

    trocas = [await gravar(client, dono, rota, **duplo, tipo="composto") for _ in range(2)]

    # A segunda chamada não muda nada e recebe a mesma resposta: ficam só a receita e os adicionais enviados, na ordem enviada.
    assert [(resposta.status_code, resposta.json()) for resposta in trocas] == [(200, {"id": itens["xbacon"]["id"], **PRODUTO, **duplo, **COMPOSTO})] * 2
    assert await ver(client, dono, "produtos") == [itens["bacon"], itens["carne"], itens["pao"], trocas[1].json()]
    # O bacon saiu da receita e do adicional de verdade: já pode virar composto. O pão continua na receita, e não pode.
    viram = [await gravar(client, dono, f"produtos/{itens[chave]['id']}", tipo="composto", receita=[item(itens["carne"])]) for chave in ("bacon", "pao")]
    assert [resposta.status_code for resposta in viram] == [200, 422]
    # De volta a vendido por unidade, mesmo enviado com `controla_estoque` desligado: sem receita, com prateleira própria, e já pode ser ingrediente.
    simples = await gravar(client, dono, rota, controla_estoque=False)
    assert (simples.status_code, simples.json()) == (200, {"id": itens["xbacon"]["id"], **PRODUTO})
    assert (await gravar(client, dono, f"produtos/{itens['pao']['id']}", tipo="composto", receita=[item(simples.json())])).status_code == 200


async def test_ingrediente_em_uso_pode_ser_alterado_e_a_receita_de_quem_usa_fica_como_estava(client, dono):
    itens = await montar_lanchonete(client, dono)

    integral = await gravar(client, dono, f"produtos/{itens['pao']['id']}", nome="Pão integral", preco_centavos=150, adicionais=[extra(itens["bacon"])])

    assert (integral.status_code, integral.json()) == (200, {"id": itens["pao"]["id"], **PRODUTO, "nome": "Pão integral", "preco_centavos": 150, "adicionais": [extra(itens["bacon"])]})
    assert await ver(client, dono, "produtos") == [itens["bacon"], itens["carne"], integral.json(), itens["xbacon"]]


async def test_ingrediente_de_outra_loja_ou_que_nao_existe_nao_entra_na_receita_nem_no_adicional(client, dono, outra_loja):
    itens = await montar_lanchonete(client, dono)
    arroz, feijao = [(await gravar(client, outra_loja, "produtos", nome=nome)).json() for nome in ("Arroz", "Feijão")]

    # O ingrediente de outra loja recebe a mesma resposta do que não existe, ou de um número que nem cabe no banco, mesmo ao lado de um da própria loja.
    for numero in (itens["pao"]["id"], 999_999, 0, -1, 2**31, 10**30):
        for campos in ({"tipo": "composto", "receita": [item(feijao), item({"id": numero})]}, {"adicionais": [extra(feijao), extra({"id": numero}, nome="Outro")]}):
            for rota in ("produtos", f"produtos/{arroz['id']}"):
                resposta = await gravar(client, outra_loja, rota, **campos)
                assert (resposta.status_code, resposta.json()) == (404, {"detail": "Ingrediente não encontrado"}), (numero, campos, rota)
    assert await ver(client, outra_loja, "produtos") == [arroz, feijao]
    # Com ingrediente da própria loja, a outra loja monta a receita dela, e nenhuma das duas vê a receita nem o adicional da outra.
    baiao = await gravar(client, outra_loja, f"produtos/{arroz['id']}", nome="Baião", tipo="composto", receita=[item(feijao)], adicionais=[extra(feijao)])
    assert (baiao.status_code, await ver(client, outra_loja, "produtos")) == (200, [baiao.json(), feijao])
    assert await ver(client, dono, "produtos") == [itens[chave] for chave in ("bacon", "carne", "pao", "xbacon")]


async def test_duas_trocas_da_mesma_receita_ao_mesmo_tempo_deixam_uma_delas_inteira(client, dono):
    itens = await montar_lanchonete(client, dono)
    rota = f"produtos/{itens['xbacon']['id']}"
    simples = {"tipo": "composto", "receita": [item(itens["pao"])], "adicionais": [extra()]}
    duplo = {"tipo": "composto", "receita": [item(itens["carne"], 2000), item(itens["pao"], 2000)], "adicionais": [extra(itens["carne"]), extra(itens["bacon"], nome="Outro")]}

    trocas = await ao_mesmo_tempo(client, dono, {"rota": rota, **simples}, {"rota": rota, **duplo})

    assert [resposta.status_code for resposta in trocas] == [200, 200]
    # Não sobra uma mistura das duas: ficam a receita e os adicionais de quem gravou por último.
    assert (await ver(client, dono, "produtos"))[-1] in [resposta.json() for resposta in trocas]


async def test_produto_nao_vira_composto_ao_mesmo_tempo_em_que_entra_como_ingrediente_em_outro(client, dono):
    itens = await montar_lanchonete(client, dono)
    queijo = (await gravar(client, dono, "produtos", nome="Queijo", vendavel=False)).json()

    vira_composto = {"rota": f"produtos/{queijo['id']}", "nome": "Queijo", "tipo": "composto", "receita": [item(itens["pao"])]}
    respostas = await ao_mesmo_tempo(client, dono, vira_composto, {"rota": "produtos", "nome": "X-queijo", "tipo": "composto", "receita": [item(queijo)]})

    # Só uma das duas gravações vale: com as duas, um composto ficaria como ingrediente de outro.
    assert sorted(resposta.status_code for resposta in respostas) in ([200, 422], [201, 422])
    produtos = await ver(client, dono, "produtos")
    usados = {linha["ingrediente_id"] for produto in produtos for linha in produto["receita"] + produto["adicionais"]}
    assert not usados & {produto["id"] for produto in produtos if produto["tipo"] == "composto"}
