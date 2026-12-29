"""A venda: adicionais, cliente, entrega e a baixa do estoque. O x-bacon custa R$ 22,00 e o bacon extra, R$ 5,00; o refrigerante custa R$ 7,00, o gelo dele, R$ 0,50, e o limão, R$ 1,00. Estoque em milésimos."""
import asyncio
from datetime import datetime

import pytest
from sqlmodel import select

from app import database as app_database
from app.models import Addon, Category, Order, Perfil, RecipeItem
from app.schemas.pedidos import PedidoDados
from app.services import estoque
from app.services.pedidos import _resumir
from tests.ajudas import CLIENTE, ENDERECO, ao_mesmo_tempo, cancelar, criar_acesso, em_fila, enviar, fechar, gravar, lancar, montar_lanchonete, pagar, pedir, plantar_movimento, ver

COM_BACON, COM_LIMAO = {"adicionais": ["Bacon extra"]}, {"adicionais": ["Limão"]}


@pytest.fixture
async def cardapio(client, dono) -> dict[str, dict]:
    """O limão vem antes de todos e o queijo, depois: a ordem do número é a das travas."""
    limao = (await gravar(client, dono, "produtos", nome="Limão", vendavel=False)).json()
    itens = await montar_lanchonete(client, dono)
    adicionais = [{"nome": "Gelo", "preco_centavos": 50}, {"nome": "Limão", "preco_centavos": 100, "ingrediente_id": limao["id"], "quantidade": 250}]
    refri = (await gravar(client, dono, "produtos", adicionais=adicionais)).json()
    return itens | {"limao": limao, "refri": refri, "queijo": (await gravar(client, dono, "produtos", nome="Queijo", unidade="kg", vendavel=False)).json()}


@pytest.fixture
async def cliente(client, dono) -> dict:
    return (await gravar(client, dono, "clientes")).json()


async def contar(client, quem, cardapio: dict[str, dict], **contados: int) -> None:
    for chave, quantidade in contados.items():
        assert (await lancar(client, quem, "contagens", cardapio[chave], quantidade)).status_code == 201


async def alterar(client, quem, produto: dict, **campos):
    return await gravar(client, quem, f"produtos/{produto['id']}", **produto | campos)


async def saldos(client, quem) -> dict[str, int]:
    """O saldo do que já teve movimento, pelo nome."""
    return {linha["nome"]: linha["saldo"] for linha in await ver(client, quem, "estoque/saldos") if linha["situacao"] != "sem_contagem"}


async def vendas(client, quem, pedido) -> dict[int, int]:
    """O que o pedido escreveu no livro, pelo número do produto. Falha se um produto aparecer em duas linhas."""
    linhas = [linha for linha in await ver(client, quem, "estoque/movimentos") if linha["pedido_id"] == pedido.json()["id"]]
    assert {(linha["tipo"], linha["motivo"], linha["registrado_por"]) for linha in linhas} <= {("venda", "", quem.nome)}
    assert len({linha["produto_id"] for linha in linhas}) == len(linhas)
    return {linha["produto_id"]: linha["quantidade"] for linha in linhas}


async def test_adicionais_entram_no_valor_de_cada_unidade_e_ficam_no_pedido_como_estavam(client, dono, cardapio):
    xbacon, refri = cardapio["xbacon"], cardapio["refri"]
    itens = [(xbacon, 2, COM_BACON), (refri, 3, {"adicionais": [" Limão ", "Gelo"]}), (xbacon, 1)]

    # O total sem os adicionais, ou com eles uma vez só, é recusado com o valor certo.
    recusas = [await gravar(client, dono, **pedir(total, *itens)) for total in (8700, 9350)]
    criado = await gravar(client, dono, **pedir(10_150, *itens))

    assert [(resposta.status_code, resposta.json()["total_centavos"]) for resposta in recusas] == [(409, 10_150)] * 2
    bacon, gelo, limao = [{"nome": nome, "preco_centavos": preco} for nome, preco in (("Bacon extra", 500), ("Gelo", 50), ("Limão", 100))]
    assert (criado.status_code, criado.json()["total_centavos"]) == (201, 10_150)
    # O preço do produto continua separado, e os adicionais voltam na ordem enviada.
    assert [(item["produto_id"], item["preco_centavos"], item["adicionais"], item["total_centavos"]) for item in criado.json()["itens"]] == [(xbacon["id"], 2200, [bacon], 5400), (refri["id"], 700, [limao, gelo], 2550), (xbacon["id"], 2200, [], 2200)]
    await alterar(client, dono, refri, adicionais=[gelo | {"preco_centavos": 900}])
    await alterar(client, dono, xbacon, adicionais=[])
    assert await ver(client, dono, f"pedidos/{criado.json()['id']}") == criado.json()


async def test_adicional_que_o_produto_nao_tem_e_recusado_e_o_cadastro_nao_aceita_dois_com_o_mesmo_nome(client, dono, cardapio):
    xbacon, refri = cardapio["xbacon"], cardapio["refri"]
    for errado, produto in (((xbacon, 1, {"adicionais": ["Bacon extra", "Gelo"]}), "X-bacon"), ((refri, 1, COM_BACON), "Refrigerante lata")):
        recusa = await gravar(client, dono, **pedir(2700, (xbacon, 1, COM_BACON), errado))
        assert (recusa.status_code, recusa.json()) == (422, {"detail": f"{produto} não tem esse adicional"})

    repetidos = [xbacon["adicionais"][0], {"nome": " BACON Extra ", "preco_centavos": 900}]
    recusas = [await gravar(client, dono, rota, **xbacon | {"adicionais": repetidos}) for rota in ("produtos", f"produtos/{xbacon['id']}")]

    assert [(resposta.status_code, resposta.json()) for resposta in recusas] == [(422, {"detail": "Dois adicionais do mesmo produto não têm o mesmo nome"})] * 2
    assert xbacon in await ver(client, dono, "produtos")


async def test_de_dois_adicionais_antigos_de_mesmo_nome_vale_sempre_o_primeiro(client, dono, cardapio):
    refri, pao, bacon = cardapio["refri"], cardapio["pao"], cardapio["bacon"]
    await contar(client, dono, cardapio, pao=5000, bacon=5000)
    # O cadastro de hoje recusa: estes são de antes da regra. Trocar o ingrediente do primeiro põe a linha dele depois da outra na tabela, com o mesmo número.
    async with app_database.async_session_maker() as session:
        primeiro, segundo = [Addon(loja_id=dono.loja_id, produto_id=refri["id"], nome="Combo", preco_centavos=preco, ingrediente_id=item["id"], quantidade=1000) for preco, item in ((300, bacon), (900, bacon))]
        for adicional in (primeiro, segundo):
            session.add(adicional)
            await session.flush()
        primeiro.ingrediente_id = pao["id"]
        await session.commit()

    recusado, vendido = [await gravar(client, dono, **pedir(total, (refri, 1, {"adicionais": ["Combo"]}))) for total in (1600, 1000)]

    assert (recusado.status_code, recusado.json()["total_centavos"], vendido.status_code) == (409, 1000, 201)
    assert await vendas(client, dono, vendido) == {pao["id"]: -1000}


@pytest.mark.parametrize("tipo", ["balcao", "retirada", "entrega"])
async def test_pedido_de_qualquer_tipo_guarda_o_cliente_como_estava_e_vale_o_nome_que_o_atendente_escreveu(client, dono, cardapio, cliente, tipo):
    campos = {"tipo": tipo, "cliente_id": cliente["id"]} | ({"endereco": ENDERECO} if tipo == "entrega" else {})
    enviados = [pedir(700, (cardapio["refri"], 1), **campos, **nome) for nome in ({}, {"nome": "  "}, {"nome": " Zé "})]

    criados = [await gravar(client, dono, **enviado) for enviado in enviados]

    pedidos = [resposta.json() for resposta in criados]
    esperado = [(tipo, nome, CLIENTE["telefone"], cliente["id"], campos.get("endereco")) for nome in (CLIENTE["nome"], CLIENTE["nome"], "Zé")]
    assert [(pedido["tipo"], pedido["nome"], pedido["telefone"], pedido["cliente_id"], pedido["endereco"]) for pedido in pedidos] == esperado
    # Sem endereço, a coluna fica nula de verdade, como nos pedidos antigos.
    async with app_database.async_session_maker() as session:
        assert len((await session.exec(select(Order).where(Order.endereco.is_(None)))).all()) == (0 if tipo == "entrega" else 3)
    # Mudar o cadastro não altera o pedido antigo, e o reenvio ainda é reconhecido.
    await gravar(client, dono, f"clientes/{cliente['id']}", nome="Outro", telefone="4333334444", enderecos=[])
    assert [await ver(client, dono, f"pedidos/{pedido['id']}") for pedido in pedidos] == pedidos
    assert [(resposta.status_code, resposta.json()) for resposta in [await gravar(client, dono, **enviado) for enviado in enviados]] == [(200, pedido) for pedido in pedidos]


async def test_entrega_precisa_de_cliente_e_endereco_e_so_ela_tem_endereco(client, dono, cardapio, cliente):
    quem, onde = {"cliente_id": cliente["id"]}, {"endereco": ENDERECO}
    casos = [("entrega", {}, "Entrega precisa de cliente e endereço"), ("entrega", quem, "Entrega precisa de endereço"), ("entrega", onde, "Entrega precisa de cliente"), ("entrega", {**quem, **onde, "mesa": "4"}, "Mesa é só para pedido de balcão")]
    casos += [(tipo, {**quem, **onde}, "Endereço é só para pedido de entrega") for tipo in ("balcao", "retirada")]

    recusas = [await gravar(client, dono, **pedir(700, (cardapio["refri"], 1), tipo=tipo, **campos)) for tipo, campos, _ in casos]

    assert [(resposta.status_code, resposta.json()) for resposta in recusas] == [(422, {"detail": motivo}) for *_, motivo in casos]
    # Hoje ele pede em outro lugar: o endereço fica no pedido, aparado, e o cadastro continua como estava.
    outro = {"logradouro": " Rua Nova ", "numero": "s/n", "bairro": "Vila"}
    criado = await gravar(client, dono, **pedir(700, (cardapio["refri"], 1), tipo="entrega", endereco=outro, **quem))
    assert (criado.status_code, criado.json()["endereco"]) == (201, {"logradouro": "Rua Nova", "numero": "s/n", "bairro": "Vila", "complemento": "", "referencia": ""})
    assert await ver(client, dono, "clientes") == [cliente] and await ver(client, dono, f"clientes/{cliente['id']}/pedidos") == [criado.json()]


async def test_a_taxa_escrita_na_entrega_entra_no_total_que_se_confere_e_se_paga(client, dono, cardapio, cliente):
    entrega = {"tipo": "entrega", "cliente_id": cliente["id"], "endereco": ENDERECO}
    com_taxa = pedir(2950, (cardapio["xbacon"], 1), **entrega, taxa_de_entrega_centavos=750)

    # O total sem a taxa é recusado, com o valor certo na resposta.
    sem_ela = await gravar(client, dono, **com_taxa | {"total_centavos": 2200})
    criado, repetido, outra_taxa = [await gravar(client, dono, **com_taxa | campos) for campos in ({}, {}, {"taxa_de_entrega_centavos": 700, "total_centavos": 2900})]

    assert (sem_ela.status_code, sem_ela.json()["total_centavos"]) == (409, 2950)
    pedido = criado.json()
    assert (criado.status_code, pedido["taxa_de_entrega_centavos"], pedido["total_centavos"], pedido["itens"][0]["total_centavos"]) == (201, 750, 2950, 2200)
    assert (repetido.status_code, repetido.json(), outra_taxa.status_code) == (200, pedido, 409)
    await enviar(client, dono, "caixa/abrir", fundo_centavos=0)
    assert [(await pagar(client, dono, pedido["id"], ("pix", valor))).status_code for valor in (2200, 2950)] == [422, 201]
    assert [cobrado["total_centavos"] for cobrado in await ver(client, dono, "fila")] == [2950]
    # Cancelado, o cliente recebe de volta também a taxa.
    await cancelar(client, dono, pedido["id"])
    assert (await fechar(client, dono)).json()["devolvido_pix_centavos"] == 2950
    # De zero, que é a entrega grátis, até R$ 999,99. Sem o campo, a taxa é zero.
    limites = [await gravar(client, dono, **pedir(700 + taxa, (cardapio["refri"], 1), **entrega, taxa_de_entrega_centavos=taxa)) for taxa in (0, 99_999)]
    calada = await gravar(client, dono, **pedir(700, (cardapio["refri"], 1), **entrega))
    assert [(resposta.status_code, resposta.json()["taxa_de_entrega_centavos"]) for resposta in (*limites, calada)] == [(201, 0), (201, 99_999), (201, 0)]
    for errada in (-1, 100_000, 7.5, "750", True, None):
        recusa = await gravar(client, dono, **pedir(700, (cardapio["refri"], 1), **entrega, taxa_de_entrega_centavos=errada))
        assert recusa.status_code == 422 and isinstance(recusa.json()["detail"], list), errada
    for tipo in ("balcao", "retirada"):
        recusa = await gravar(client, dono, **pedir(1450, (cardapio["refri"], 1), tipo=tipo, taxa_de_entrega_centavos=750))
        assert (recusa.status_code, recusa.json()) == (422, {"detail": "Taxa de entrega é só para pedido de entrega"})


async def test_campo_com_nome_errado_repetido_ou_fora_do_formato_e_recusado_e_so_espacos_valem_como_nao_informado(client, dono, cardapio, cliente):
    refri = cardapio["refri"]
    entrega = {"tipo": "entrega", "cliente_id": cliente["id"], "endereco": ENDERECO}
    item = pedir(0, (refri, 1))["itens"][0]
    errados = [{"loja_id": 1}, {"observacao": "sem gelo"}, *[{"itens": [item | campos]} for campos in ({"preco_centavos": 1}, {"obs": "sem gelo"})]]
    errados += [{"cliente_id": valor} for valor in ("1", 1.0, True)] + [{"itens": [item | {"adicionais": valor}]} for valor in ("Gelo", ["Gelo", " Gelo"], [f"Gelo {numero}" for numero in range(21)], [7], None)]
    errados += [{"endereco": valor} for valor in ("Rua", {}, ENDERECO | {"cep": "86000-000"}, ENDERECO | {"bairro": " "}, ENDERECO | {"numero": "1" * 11}, {**ENDERECO, "logradouro": None})]

    for errado in errados:
        recusa = await gravar(client, dono, **pedir(700, (refri, 1), **entrega) | errado)
        # Uma lista de motivos é a recusa do formato; a das regras é um texto.
        assert recusa.status_code == 422 and isinstance(recusa.json()["detail"], list), errado
    repetida = await gravar(client, dono, **pedir(2200, (cardapio["xbacon"], 1, {"remocoes": ["sem cebola", " sem cebola "]})))
    assert repetida.status_code == 422 and await ver(client, dono, f"clientes/{cliente['id']}/pedidos") == []
    # Vinte nomes ainda cabem no formato: quem recusa é a regra do produto.
    vinte = await gravar(client, dono, **pedir(700, (refri, 1, {"adicionais": [f"Gelo {numero}" for numero in range(20)]})))
    assert vinte.json() == {"detail": "Refrigerante lata não tem esse adicional"}
    for tipo, mesa in (("balcao", "   "), ("retirada", "   "), ("balcao", ""), ("balcao", None)):
        enviado = pedir(700, (refri, 1), tipo=tipo)
        criado, repetido = await gravar(client, dono, **enviado, nome="   ", mesa=mesa), await gravar(client, dono, **enviado)
        assert (criado.status_code, criado.json()["nome"], criado.json()["mesa"]) == (201, "", None) and (repetido.status_code, repetido.json()) == (200, criado.json())


def test_o_resumo_de_um_pedido_sem_os_campos_novos_e_o_mesmo_de_antes_deles():
    itens = [{"produto_id": 4, "unidades": 2, "remocoes": ["sem cebola"], "observacao": "bem passado"}, {"produto_id": 5, "unidades": 1}]
    antigo = {"identificador": "0f5b9a52-3c1e-4c0e-9a53-6f0b8f1f2a11", "tipo": "balcao", "nome": "Ana", "mesa": "4", "itens": itens, "total_centavos": 5100}

    # O valor foi escrito com o código do pedido 23: se mudar, o reenvio de um pedido antigo vira "outro pedido".
    assert _resumir(PedidoDados.model_validate(antigo)) == "0bb1224c48652749aaebfcbd1ddf46e8a5c77ffa9abf8478c4386b6ba60ccd96"
    novos = [{"cliente_id": 1}, {"endereco": ENDERECO}, {"taxa_de_entrega_centavos": 1}, {"itens": [itens[0], itens[1] | {"adicionais": ["Gelo"]}]}]
    assert len({_resumir(PedidoDados.model_validate(antigo | novo)) for novo in ({}, *novos)}) == 5


async def test_pedido_baixa_a_soma_do_que_gastou_numa_linha_por_produto_e_o_repetido_nao_baixa_de_novo(client, dono, cardapio):
    await contar(client, dono, cardapio, pao=5000, bacon=1000, refri=9000, limao=1000)
    itens = [(cardapio["xbacon"], 2, COM_BACON), (cardapio["refri"], 3, {"adicionais": ["Limão", "Gelo"]}), (cardapio["xbacon"], 1), (cardapio["refri"], 1)]
    antes = await ver(client, dono, "estoque/movimentos")

    enviado = pedir(10_850, *itens)
    criado, repetido = [await gravar(client, dono, **enviado) for _ in range(2)]

    # O bacon sai da receita, 50 em cada um dos três, e dos dois extras. O hambúrguer nunca foi contado: vende sem limite e sem linha.
    gasto = {"pao": -3000, "bacon": -250, "refri": -4000, "limao": -750}
    assert (criado.status_code, repetido.status_code, await vendas(client, dono, criado)) == (201, 200, {cardapio[chave]["id"]: quantidade for chave, quantidade in gasto.items()})
    assert await saldos(client, dono) == {"Pão": 2000, "Bacon": 750, "Refrigerante lata": 5000, "Limão": 250}
    depois = await ver(client, dono, "estoque/movimentos")
    assert depois[4:] == antes and [linha["pedido_id"] for linha in antes] == [None] * 4
    # O mesmo pedido enviado duas vezes ao mesmo tempo também baixa uma vez só.
    respostas = await ao_mesmo_tempo(client, dono, *[pedir(700, (cardapio["refri"], 1))] * 2)
    assert sorted(resposta.status_code for resposta in respostas) == [200, 201] and (await saldos(client, dono))["Refrigerante lata"] == 4000


async def test_categoria_que_nao_controla_nao_baixa_nem_a_receita_nem_os_adicionais(client, dono, cardapio):
    lanches = (await gravar(client, dono, "categorias", nome="Lanches", controla_estoque=False)).json()["id"]
    await contar(client, dono, cardapio, pao=1000, bacon=1000, refri=1000, limao=1000)
    itens, total = [(cardapio["xbacon"], 3, COM_BACON), (cardapio["refri"], 3, COM_LIMAO)], 10_500
    assert (await gravar(client, dono, **pedir(total, *itens))).status_code == 409

    # O ingrediente numa categoria assim não baixa nem limita, mesmo já contado; o resto da receita continua valendo.
    await alterar(client, dono, cardapio["pao"], categoria_id=lanches)
    so_o_bacon = await gravar(client, dono, **pedir(2700, (cardapio["xbacon"], 1, COM_BACON)))
    # Agora são os produtos vendidos: não sai nada, nem dos ingredientes que controlam.
    for chave in ("xbacon", "refri"):
        await alterar(client, dono, cardapio[chave], categoria_id=lanches)
    nada = await gravar(client, dono, **pedir(total, *itens))

    assert [resposta.status_code for resposta in (so_o_bacon, nada)] == [201, 201]
    assert [await vendas(client, dono, resposta) for resposta in (so_o_bacon, nada)] == [{cardapio["bacon"]["id"]: -100}, {}]


async def test_sem_estoque_para_o_pedido_inteiro_ele_nao_entra_e_a_recusa_diz_o_que_falta_e_quanto_resta(client, dono, cardapio):
    xbacon, refri = cardapio["xbacon"], cardapio["refri"]
    await contar(client, dono, cardapio, refri=2000, bacon=149, limao=0)
    # Cada item caberia sozinho: quem não cabe é a soma, com o extra e a receita juntos.
    casos = [((2100, (refri, 2), (refri, 1)), "Refrigerante lata", "2 un"), ((4900, (xbacon, 1, COM_BACON), (xbacon, 1)), "Bacon", "0,149 kg"), ((800, (refri, 1, COM_LIMAO)), "Limão", "0 un")]
    antes = await ver(client, dono, "estoque/movimentos")

    for pedido, falta, resta in casos:
        recusa = await gravar(client, dono, **pedir(*pedido))
        assert (recusa.status_code, recusa.json()) == (409, {"detail": f"Falta estoque de {falta} para este pedido. Resta: {resta}"})
    assert await ver(client, dono, "estoque/movimentos") == antes
    # O que resta cabe até a última unidade, e a recusa não gastou número.
    aceito = await gravar(client, dono, **pedir(4100, (refri, 2), (xbacon, 1, COM_BACON)))
    assert (aceito.status_code, aceito.json()["numero"], await saldos(client, dono)) == (201, 1, {"Refrigerante lata": 0, "Bacon": 49, "Limão": 0})
    # Saldo quebrado, e saldo que uma perda deixou negativo: para quem vende, resta zero.
    for produto, lancado, vendido, resta in ((refri, 1500, (1400, (refri, 2)), "1,500 un"), (refri, -2500, (1400, (refri, 2)), "0 un"), (cardapio["bacon"], 951, (46_200, (xbacon, 21)), "1,000 kg")):
        await plantar_movimento(dono, produto, "entrada", lancado)
        assert (await gravar(client, dono, **pedir(*vendido))).json()["detail"].endswith(f"Resta: {resta}")


async def test_dez_pedidos_ao_mesmo_tempo_disputam_a_ultima_lata_e_so_um_leva(client, dono, cardapio):
    await contar(client, dono, cardapio, refri=1000)

    respostas = await ao_mesmo_tempo(client, dono, *[pedir(700, (cardapio["refri"], 1)) for _ in range(10)])

    assert sorted(resposta.status_code for resposta in respostas) == [201] + [409] * 9 and await saldos(client, dono) == {"Refrigerante lata": 0}


async def test_pedido_e_contagem_ao_mesmo_tempo_entram_um_depois_do_outro(client, dono, cardapio):
    refri = cardapio["refri"]
    await contar(client, dono, cardapio, refri=5000)

    contado, recusado = await em_fila(refri, lancar(client, dono, "contagens", refri, 1000), gravar(client, dono, **pedir(1400, (refri, 2))))
    assert (contado.status_code, recusado.status_code, await saldos(client, dono)) == (201, 409, {"Refrigerante lata": 1000})
    vendido, contado = await em_fila(refri, gravar(client, dono, **pedir(700, (refri, 1))), lancar(client, dono, "contagens", refri, 3000))

    # A contagem que esperou já desconta a lata vendida: a diferença é para zero, e o saldo é o que a pessoa contou.
    assert (vendido.status_code, contado.json()["quantidade"], await saldos(client, dono)) == (201, 3000, {"Refrigerante lata": 3000})


async def test_pedido_ao_mesmo_tempo_que_a_troca_da_receita_baixa_a_receita_que_ficou(client, dono, cardapio):
    xbacon, pao, chaves = cardapio["xbacon"], cardapio["pao"], ("limao", "pao", "queijo")
    await contar(client, dono, cardapio, **dict.fromkeys(("limao", "pao", "carne", "bacon", "queijo"), 90_000))
    # O limão é o primeiro na ordem das travas e o queijo é o último: nenhum dos dois estava na receita que o pedido leu.
    nova = [{"ingrediente_id": cardapio[chave]["id"], "quantidade": 7} for chave in chaves]
    outro = {"nome": "Limonada", "tipo": "composto", "receita": nova[:2]}

    for _ in range(5):
        # Quem cria a limonada pega o limão e quer o pão, que o pedido segura: se ele não soltasse o pão antes de recomeçar, os dois ficariam presos.
        trocada, vendido, *criadas = await em_fila(pao, alterar(client, dono, xbacon, receita=nova), gravar(client, dono, **pedir(2200, (xbacon, 1))), *[gravar(client, dono, "produtos", **outro) for _ in range(3)])
        assert [resposta.status_code for resposta in (trocada, vendido, *criadas)] == [200, 201, 201, 201, 201]
        assert await vendas(client, dono, vendido) == {cardapio[chave]["id"]: -7 for chave in chaves}
        # O pedido chega primeiro: a troca espera, e ele baixa a receita de antes.
        vendido, voltou = await em_fila(pao, gravar(client, dono, **pedir(2200, (xbacon, 1))), alterar(client, dono, xbacon))
        assert (vendido.status_code, voltou.status_code, await vendas(client, dono, vendido)) == (201, 200, {cardapio[chave]["id"]: -7 for chave in chaves})


async def test_receita_e_preco_trocados_entre_a_leitura_e_a_trava_valem_os_que_ficaram(client, dono, cardapio, monkeypatch):
    xbacon, ler, leituras = cardapio["xbacon"], estoque._ler_receitas, []
    nova = {"receita": [{"ingrediente_id": cardapio["queijo"]["id"], "quantidade": 7}]}
    # A receita muda depois da primeira leitura, e o pedido recomeça; o preço muda depois da leitura do recomeço, quando ele já tinha lido o produto uma vez.
    trocas = {1: nova, 3: nova | {"preco_centavos": 2500}}

    async def ler_e_trocar(*pedido):
        lido = await ler(*pedido)
        leituras.append(lido)
        if len(leituras) in trocas:
            assert (await alterar(client, dono, xbacon, **trocas[len(leituras)])).status_code == 200
        return lido

    await contar(client, dono, cardapio, queijo=1000, pao=1000)
    monkeypatch.setattr(estoque, "_ler_receitas", ler_e_trocar)
    recusado = await gravar(client, dono, **pedir(2200, (xbacon, 1)))
    aceito = await gravar(client, dono, **pedir(2500, (xbacon, 1)))

    assert (recusado.status_code, recusado.json()["total_centavos"], len(leituras)) == (409, 2500, 6)
    assert (aceito.status_code, await vendas(client, dono, aceito)) == (201, {cardapio["queijo"]["id"]: -7})


async def test_pedido_ao_mesmo_tempo_que_a_troca_da_categoria_baixa_como_ela_ficou(client, dono, cardapio):
    bebidas, livres = [(await gravar(client, dono, "categorias", nome=nome, controla_estoque=controla)).json() for nome, controla in (("Bebidas", True), ("Livres", False))]
    refri = (await alterar(client, dono, cardapio["refri"], categoria_id=bebidas["id"])).json()
    await contar(client, dono, cardapio, refri=9000)
    desligar, ligar = [{"rota": f"categorias/{bebidas['id']}", **bebidas, "controla_estoque": controla} for controla in (False, True)]
    baixou = {refri["id"]: -1000}

    vendido, desligada = await em_fila(bebidas, gravar(client, dono, **pedir(700, (refri, 1))), gravar(client, dono, **desligar), tabela=Category)
    assert (vendido.status_code, desligada.status_code, await vendas(client, dono, vendido)) == (201, 200, baixou)
    ligada, vendido = await em_fila(bebidas, gravar(client, dono, **ligar), gravar(client, dono, **pedir(700, (refri, 1))), tabela=Category)
    assert (ligada.status_code, vendido.status_code, await vendas(client, dono, vendido)) == (200, 201, baixou)
    # O mesmo quando é o produto que muda de categoria.
    mudado, vendido = await em_fila(refri, alterar(client, dono, refri, categoria_id=livres["id"]), gravar(client, dono, **pedir(700, (refri, 1))))
    assert (mudado.status_code, vendido.status_code, await vendas(client, dono, vendido)) == (200, 201, {})


async def test_vender_lancar_e_mudar_o_cadastro_ao_mesmo_tempo_nunca_ficam_presos_um_no_outro(client, dono, cardapio, cliente):
    categorias = [(await gravar(client, dono, "categorias", nome=nome)).json() for nome in ("Bebidas", "Lanches")]
    ingredientes, entrega = ("limao", "pao", "carne", "bacon", "queijo"), {"tipo": "entrega", "cliente_id": cliente["id"], "endereco": ENDERECO}
    await contar(client, dono, cardapio, **dict.fromkeys(ingredientes, 5000))
    await asyncio.gather(*[ver(client, dono, "produtos") for _ in range(16)])

    for rodada in range(6):
        receita = [{"ingrediente_id": cardapio[chave]["id"], "quantidade": 1000} for chave in (ingredientes[rodada % 5:] + ingredientes[:rodada % 5])[:3]]
        gravacoes = [alterar(client, dono, cardapio[chave], categoria_id=categorias[(rodada + passo) % 2]["id"], **({"receita": receita} if chave == "xbacon" else {})) for passo, chave in enumerate(("xbacon", "refri", "bacon", "limao"))]
        gravacoes += [gravar(client, dono, f"categorias/{alvo['id']}", **alvo | {"controla_estoque": bool(rodada % 2)}) for alvo in categorias] + [gravar(client, dono, f"clientes/{cliente['id']}", telefone=f"4390000123{rodada}")]
        lancamentos = [lancar(client, dono, "entradas", cardapio[chave]) for chave in ("queijo", "pao", "limao")]
        pedidos = [gravar(client, dono, **pedir(3500, (cardapio["refri"], 1, COM_LIMAO), (cardapio["xbacon"], 1, COM_BACON), **entrega)) for _ in range(5)]
        async with asyncio.timeout(20):
            respostas = await asyncio.gather(*gravacoes, *pedidos, *lancamentos)
        # O banco desfaz uma das gravações quando duas ficam presas: a resposta seria um erro, e não uma destas.
        situacoes = [resposta.status_code for resposta in respostas]
        assert situacoes[:7] == [200] * 7 and set(situacoes[7:12]) <= {201, 409} and set(situacoes[12:]) <= {201, 422}

    # A última rodada deixou tudo ligado: o livro nunca passou do que havia.
    restos = await saldos(client, dono)
    assert set(restos) == {cardapio[chave]["nome"] for chave in ingredientes} and min(restos.values()) >= 0


async def test_os_cinco_ultimos_pedidos_do_cliente_vem_do_mais_novo_e_dizem_o_produto(client, dono, cardapio, cliente):
    outro = (await gravar(client, dono, "clientes", telefone="43900009999")).json()
    refri, xbacon = cardapio["refri"], cardapio["xbacon"]
    criados = [(await gravar(client, dono, **pedir(700 * unidades + 2700, (refri, unidades), (xbacon, 1, COM_BACON), cliente_id=cliente["id"]))).json() for unidades in range(1, 7)]
    for quem in ({}, {"cliente_id": outro["id"]}):
        assert (await gravar(client, dono, **pedir(700, (refri, 1), **quem))).status_code == 201

    ultimos = await ver(client, dono, f"clientes/{cliente['id']}/pedidos")

    assert ultimos == criados[:0:-1] and len(ultimos) == 5
    assert [item["produto_id"] for item in ultimos[0]["itens"]] == [refri["id"], xbacon["id"]]
    assert len(await ver(client, dono, f"clientes/{outro['id']}/pedidos")) == 1


async def test_mais_vendidos_sao_ate_doze_a_venda_por_unidades_nos_ultimos_trinta_dias(client, dono, monkeypatch):
    def acertar_relogio(hora: str) -> None:
        monkeypatch.setattr("app.services.pedidos.agora", lambda: datetime.fromisoformat(hora))

    async def vender(*itens: tuple[dict, int]) -> None:
        assert (await gravar(client, dono, **pedir(sum(produto["preco_centavos"] * unidades for produto, unidades in itens), *itens))).status_code == 201

    assert await ver(client, dono, "produtos/mais-vendidos") == []
    antigo, velho, inativo, escondido, bala, *outros = [(await gravar(client, dono, "produtos", nome=f"Suco {numero}", preco_centavos=1 if numero == 4 else 700)).json() for numero in range(17)]
    acertar_relogio("2026-03-01T11:59:59Z")
    await vender((antigo, 900))
    acertar_relogio("2026-03-01T12:00:00Z")
    await vender((velho, 500))
    acertar_relogio("2026-03-31T12:00:00Z")
    # A bala, de um centavo, sai em dois itens de um pedido e num de outro: contam as unidades, e não os pedidos nem o valor. Os dois últimos sucos empatam.
    await vender((bala, 1), (inativo, 800), (escondido, 700), *[(produto, 2 + min(posicao, 10)) for posicao, produto in enumerate(outros)], (bala, 60))
    await vender((bala, 40))
    await alterar(client, dono, inativo, ativo=False)
    await alterar(client, dono, escondido, vendavel=False)

    # Ficam de fora o antigo, os dois que não estão à venda e os que menos saíram, depois do décimo segundo. No empate, vem antes o de menor número.
    esperados = [velho, bala, outros[10], outros[11], *outros[9:1:-1]]
    assert await ver(client, dono, "produtos/mais-vendidos") == [produto["id"] for produto in esperados] and len(esperados) == 12


@pytest.mark.parametrize(("perfil", "pode"), [(Perfil.DONO, True), (Perfil.ATENDENTE, True), (Perfil.COZINHA, False)])
async def test_dono_e_atendente_usam_as_rotas_da_venda_e_a_cozinha_nao(client, dono, cardapio, cliente, perfil, pode):
    quem = dono if perfil is Perfil.DONO else await criar_acesso("Lanchonete A", perfil, dono.loja_id)
    await contar(client, dono, cardapio, limao=1000)

    pedido = await gravar(client, quem, **pedir(800, (cardapio["refri"], 1, COM_LIMAO), tipo="entrega", cliente_id=cliente["id"], endereco=ENDERECO))
    rotas = [f"/api/clientes/{cliente['id']}/pedidos", "/api/produtos/mais-vendidos"]

    assert [pedido.status_code, *[(await client.get(rota, headers=quem.cabecalho)).status_code for rota in rotas]] == ([201, 200, 200] if pode else [403] * 3)
    assert [(await client.get(rota)).status_code for rota in rotas] == [401, 401]
    # Quem vendeu fica na linha do livro.
    assert await saldos(client, dono) == {"Limão": 750 if pode else 1000} and (not pode or await vendas(client, quem, pedido) == {cardapio["limao"]["id"]: -250})


async def test_uma_loja_nao_vende_ao_cliente_da_outra_nem_ve_os_pedidos_e_os_mais_vendidos_dela(client, dono, outra_loja, cardapio, cliente):
    arroz, vizinho = (await gravar(client, outra_loja, "produtos", nome="Arroz")).json(), (await gravar(client, outra_loja, "clientes")).json()
    await contar(client, dono, cardapio, refri=5000)
    await plantar_movimento(outra_loja, cardapio["refri"], "entrada", -5000)
    vendido = await gravar(client, dono, **pedir(700, (cardapio["refri"], 1), cliente_id=cliente["id"]))
    assert (vendido.status_code, await saldos(client, dono)) == (201, {"Refrigerante lata": 4000})
    # Uma receita e um adicional da outra loja num produto desta só existiriam por defeito: nem assim gastam ou são vendidos.
    async with app_database.async_session_maker() as session:
        errado = {"loja_id": outra_loja.loja_id, "produto_id": cardapio["xbacon"]["id"], "ingrediente_id": cardapio["refri"]["id"], "quantidade": 1000}
        session.add_all([RecipeItem(**errado), Addon(**errado, nome="Ovo", preco_centavos=0)])
        await session.commit()
    respostas = [await gravar(client, dono, **pedir(2200, (cardapio["xbacon"], 1, campos))) for campos in ({}, {"adicionais": ["Ovo"]})]
    assert ([resposta.status_code for resposta in respostas], await saldos(client, dono)) == ([201, 422], {"Refrigerante lata": 4000})

    # O cliente de outra loja recebe a mesma resposta do que não existe, ou de um número que nem cabe no banco.
    for numero in (cliente["id"], 999_999, 0, -1, 2**31, 10**30):
        respostas = [await gravar(client, outra_loja, **pedir(700, (arroz, 1), cliente_id=numero)), await client.get(f"/api/clientes/{numero}/pedidos", headers=outra_loja.cabecalho)]
        assert [(resposta.status_code, resposta.json()) for resposta in respostas] == [(404, {"detail": "Cliente não encontrado"})] * 2, numero
    assert (await gravar(client, outra_loja, **pedir(700, (arroz, 1), cliente_id=vizinho["id"]))).json()["numero"] == 1
    assert [await ver(client, quem, "produtos/mais-vendidos") for quem in (dono, outra_loja)] == [[cardapio["xbacon"]["id"], cardapio["refri"]["id"]], [arroz["id"]]]
