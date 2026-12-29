"""Receber um pedido e corrigir a forma do pagamento. Valores em centavos."""
from datetime import UTC, datetime

import pytest
from sqlmodel import select

from app import database as app_database
from app.models import Order, Payment, Perfil
from tests.ajudas import FALTA, cancelar, criar_acesso, em_fila, enviar, fechar, pagar, vender, ver

CAIXA_FECHADO = "O caixa está fechado, e o pagamento não foi gravado. Abra o caixa e receba de novo"
JA_PAGO = "Este pedido já foi pago de outra forma, e nada mudou. Se a forma está errada, corrija o pagamento"
NAO_PAGO = "Este pedido ainda não foi pago, e não há o que corrigir. Receba o pagamento"
CANCELADO = "Este pedido foi cancelado, e nada mudou: o que ele tinha recebido já voltou ao cliente, na forma em que estava"
CAIXA_DELE_FECHADO = "O caixa em que este pedido entrou já fechou, e o pagamento continua como estava. Avise o dono da diferença"
VALORES = (0, -1, 1.5, 700.0, "700", True, None, 10**15, 10**30)
# O que cada campo da parte recusa.
RECUSADOS = {"forma": ("", "cheque", "Zefa", None, FALTA), "valor_centavos": (*VALORES, FALTA), "recebido_centavos": tuple(valor for valor in VALORES if valor is not None), "troco_centavos": (0,), "nome": ("Zefa",)}


def saida(forma: str, valor: int, recebido: int | None = None, troco: int | None = None) -> dict:
    return {"forma": forma, "valor_centavos": valor, "recebido_centavos": recebido, "troco_centavos": troco}


@pytest.fixture
async def caixa(client, dono) -> dict:
    return (await enviar(client, dono, "caixa/abrir", fundo_centavos=0)).json()


async def linhas_do_pagamento() -> list[Payment]:
    """Tudo o que já foi gravado, valendo ou não."""
    async with app_database.async_session_maker() as session:
        return list((await session.exec(select(Payment).order_by(Payment.id))).all())


async def test_recebe_em_partes_calcula_o_troco_e_o_pedido_passa_a_pago(client, dono, caixa):
    atendente, antes = await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id), datetime.now(UTC)
    pedido = await ver(client, dono, f"pedidos/{await vender(client, dono, 10_000)}")
    assert (pedido["pagamento"], pedido["pagamentos"]) == ("a_receber", [])

    pago = await pagar(client, atendente, pedido["id"], ("dinheiro", 2500, 5000), ("pix", 3000), ("debito", 2000), ("credito", 1000), ("dinheiro", 1000, 1000), ("dinheiro", 500))

    # Igualdade exata: o pedido é o mesmo, e só o pagamento mudou. Sem dizer quanto o cliente entregou, não há troco a mostrar.
    partes = [saida("dinheiro", 2500, 5000, 2500), saida("pix", 3000), saida("debito", 2000), saida("credito", 1000), saida("dinheiro", 1000, 1000, 0), saida("dinheiro", 500)]
    assert (pago.status_code, pago.json()) == (201, pedido | {"pagamento": "pago", "pagamentos": partes})
    assert await ver(client, dono, f"pedidos/{pedido['id']}") == pago.json()
    linhas = await linhas_do_pagamento()
    assert {(linha.loja_id, linha.pedido_id, linha.caixa_id, linha.usuario_id, linha.trocado_por, linha.trocado_em) for linha in linhas} == {(dono.loja_id, pedido["id"], caixa["id"], atendente.usuario_id, None, None)}
    assert all(antes <= linha.criado_em <= datetime.now(UTC) for linha in linhas)


async def test_a_soma_das_partes_e_o_total_e_a_recusa_diz_quanto_falta_ou_sobra(client, dono, caixa):
    pedido = await vender(client, dono, 1_234_567)
    casos = [
        ((("pix", 1_234_566),), "falta R$ 0,01"), ((("pix", 567), ("dinheiro", 1000, 5000)), "falta R$ 12.330,00"), ((), "falta R$ 12.345,67"),
        ((("pix", 1_234_568),), "sobra R$ 0,01"), ((("pix", 1_234_567), ("debito", 123_456)), "sobra R$ 1.234,56"),
    ]

    for partes, diferenca in casos:
        recusa = await pagar(client, dono, pedido, *partes)
        assert (recusa.status_code, recusa.json()) == (422, {"detail": f"O pagamento não foi gravado: {diferenca} para o total de R$ 12.345,67. Acerte as partes e envie de novo"})
    assert (await ver(client, dono, f"pedidos/{pedido}"))["pagamento"] == "a_receber" and await linhas_do_pagamento() == []


async def test_o_que_o_cliente_entregou_e_so_da_parte_em_dinheiro_e_nao_pode_ser_menos_que_ela(client, dono, caixa):
    pedido = await vender(client, dono, 700)
    casos = [(("dinheiro", 700, 699), "O pagamento não foi gravado: o cliente entregou menos que a parte em dinheiro. Confira o valor recebido")]
    casos += [((forma, 700, 700), "O pagamento não foi gravado: só a parte em dinheiro tem valor recebido. Tire o das outras e envie de novo") for forma in ("pix", "debito", "credito")]

    for parte, recusa in casos:
        resposta = await pagar(client, dono, pedido, parte)
        assert (resposta.status_code, resposta.json()) == (422, {"detail": recusa})
    assert await linhas_do_pagamento() == []


async def test_sem_caixa_aberto_nao_recebe_e_o_pedido_continua_a_receber(client, dono):
    pedido, gratis = await vender(client, dono, 700), await vender(client, dono, 0)

    recusas = [await pagar(client, dono, pedido, ("pix", 700)), await pagar(client, dono, gratis)]

    assert [(resposta.status_code, resposta.json()) for resposta in recusas] == [(409, {"detail": CAIXA_FECHADO})] * 2
    assert (await ver(client, dono, f"pedidos/{pedido}"))["pagamento"] == "a_receber" and await linhas_do_pagamento() == []


async def test_o_mesmo_pagamento_de_novo_devolve_o_registrado_e_um_diferente_e_recusado(client, dono, caixa):
    atendente, pedido = await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id), await vender(client, dono, 2900)
    partes = [("dinheiro", 1000, 2000), ("pix", 1900)]
    pago = await pagar(client, dono, pedido, *partes)

    # Também na outra ordem, e quando outra pessoa reenvia: o dinheiro é o mesmo.
    repetidos = [await pagar(client, dono, pedido, *partes), await pagar(client, atendente, pedido, *reversed(partes))]
    outros = [(("pix", 2900),), (("dinheiro", 1000), ("pix", 1900)), (("dinheiro", 1000, 5000), ("pix", 1900)), (*partes, ("pix", 1900)), (("dinheiro", 1000, 2000),), ()]
    recusas = [await pagar(client, dono, pedido, *outro) for outro in outros]
    fechado = (await fechar(client, dono)).json()
    repetidos.append(await pagar(client, dono, pedido, *partes))

    assert [(resposta.status_code, resposta.json()) for resposta in repetidos] == [(200, pago.json())] * 3
    assert [(resposta.status_code, resposta.json()) for resposta in recusas] == [(409, {"detail": JA_PAGO})] * len(outros)
    assert (fechado["dinheiro_centavos"], fechado["pix_centavos"]) == (1000, 1900) and len(await linhas_do_pagamento()) == 2


async def test_pedido_de_total_zero_e_pago_sem_nenhuma_parte(client, dono, caixa):
    pedido = await vender(client, dono, 0)

    demais, pago, repetido, corrigido = [await pagar(client, dono, pedido, *partes, metodo=metodo) for partes, metodo in (((("pix", 1),), "POST"), ((), "POST"), ((), "POST"), ((), "PUT"))]

    assert [resposta.status_code for resposta in (demais, pago, repetido, corrigido)] == [422, 201, 200, 200]
    assert (pago.json()["pagamento"], pago.json()["pagamentos"]) == ("pago", []) and pago.json() == repetido.json() == corrigido.json()
    await fechar(client, dono)
    tardio = await pagar(client, dono, pedido, metodo="PUT")
    assert (tardio.status_code, tardio.json()) == (200, pago.json())


async def test_a_correcao_que_ja_esta_feita_responde_200_mesmo_com_o_caixa_fechado_ou_com_o_seguinte_aberto(client, dono, caixa):
    pedido = await vender(client, dono, 2900)
    await pagar(client, dono, pedido, ("dinheiro", 2900, 3000))
    certas = [("credito", 2000), ("dinheiro", 900, 1000)]
    corrigido, linhas = await pagar(client, dono, pedido, *certas, metodo="PUT"), await linhas_do_pagamento()
    fechado = (await fechar(client, dono)).json()

    repetidas = [await pagar(client, dono, pedido, *certas, metodo="PUT")]
    await enviar(client, dono, "caixa/abrir", fundo_centavos=0)
    repetidas.append(await pagar(client, dono, pedido, *reversed(certas), metodo="PUT"))
    # Só o troco diferente já é outro pagamento, e o caixa dele fechou.
    outra = await pagar(client, dono, pedido, ("credito", 2000), ("dinheiro", 900, 2000), metodo="PUT")

    assert [(resposta.status_code, resposta.json()) for resposta in repetidas] == [(200, corrigido.json())] * 2
    assert (outra.status_code, outra.json()) == (409, {"detail": CAIXA_DELE_FECHADO})
    assert await linhas_do_pagamento() == linhas and await ver(client, dono, "caixas") == [fechado]


async def test_receber_de_outra_forma_um_pedido_cancelado_diz_que_ele_foi_cancelado_e_nao_manda_corrigir(client, dono, caixa):
    pedido = await vender(client, dono, 700)
    await pagar(client, dono, pedido, ("pix", 700))
    cancelado = (await cancelar(client, dono, pedido)).json()

    recusas = [await pagar(client, dono, pedido, *partes) for partes in ([("dinheiro", 700)], [("pix", 600)], [])]

    assert [(resposta.status_code, resposta.json()) for resposta in recusas] == [(409, {"detail": CANCELADO})] * 3
    assert await ver(client, dono, f"pedidos/{pedido}") == cancelado


async def test_a_correcao_troca_a_forma_e_a_anterior_fica_marcada_com_quem_trocou_e_quando(client, dono, caixa):
    atendente, pedido = await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id), await vender(client, dono, 2900)
    recusa = await pagar(client, dono, pedido, ("pix", 2900), metodo="PUT")
    assert (recusa.status_code, recusa.json()) == (409, {"detail": NAO_PAGO})
    pago, antes = (await pagar(client, dono, pedido, ("dinheiro", 2900, 3000))).json(), datetime.now(UTC)

    corrigido = await pagar(client, atendente, pedido, ("credito", 2000), ("dinheiro", 900), metodo="PUT")
    # Corrigir para o que já vale não troca nada, e a soma também é conferida aqui.
    igual, errado = await pagar(client, dono, pedido, ("credito", 2000), ("dinheiro", 900), metodo="PUT"), await pagar(client, dono, pedido, ("pix", 2800), metodo="PUT")

    assert (corrigido.status_code, corrigido.json()) == (200, pago | {"pagamentos": [saida("credito", 2000), saida("dinheiro", 900)]})
    assert (igual.status_code, igual.json(), errado.status_code) == (200, corrigido.json(), 422) and await ver(client, dono, f"pedidos/{pedido}") == corrigido.json()
    # O pagamento antigo, enviado de novo por um aparelho atrasado, já não é o que vale.
    assert (await pagar(client, dono, pedido, ("dinheiro", 2900, 3000))).json() == {"detail": JA_PAGO}
    trocada, *novas = await linhas_do_pagamento()
    assert (trocada.forma, trocada.valor_centavos, trocada.recebido_centavos, trocada.usuario_id, trocada.trocado_por) == ("dinheiro", 2900, 3000, dono.usuario_id, atendente.usuario_id)
    assert antes <= trocada.trocado_em <= datetime.now(UTC)
    assert [(linha.forma, linha.valor_centavos, linha.caixa_id, linha.usuario_id, linha.trocado_por, linha.trocado_em) for linha in novas] == [("credito", 2000, caixa["id"], atendente.usuario_id, None, None), ("dinheiro", 900, caixa["id"], atendente.usuario_id, None, None)]
    fechado = (await fechar(client, dono)).json()
    assert (fechado["credito_centavos"], fechado["dinheiro_centavos"]) == (2000, 900)


async def test_depois_que_o_caixa_do_pedido_fecha_o_pagamento_nao_muda_mais_nem_com_outro_aberto(client, dono, caixa):
    pedido = await vender(client, dono, 700)
    pago = (await pagar(client, dono, pedido, ("dinheiro", 700))).json()
    fechado = (await fechar(client, dono)).json()

    recusas = [await pagar(client, dono, pedido, ("pix", 700), metodo="PUT")]
    await enviar(client, dono, "caixa/abrir", fundo_centavos=0)
    recusas.append(await pagar(client, dono, pedido, ("pix", 700), metodo="PUT"))

    assert [(resposta.status_code, resposta.json()) for resposta in recusas] == [(409, {"detail": CAIXA_DELE_FECHADO})] * 2
    assert await ver(client, dono, f"pedidos/{pedido}") == pago and await ver(client, dono, "caixas") == [fechado]
    assert (await fechar(client, dono)).json()["pix_centavos"] == 0


@pytest.mark.parametrize(("primeira", "segunda", "situacoes", "vale"), [
    (("POST", "pix"), ("POST", "pix"), [201, 200], "pix"), (("POST", "pix"), ("POST", "debito"), [201, 409], "pix"), (("PUT", "debito"), ("PUT", "credito"), [200, 200], "credito"),
    # Receber e corrigir seguram o pedido e o caixa na mesma ordem: se um dos dois a trocasse, aqui um ficaria preso à espera do outro.
    (("POST", "pix"), ("PUT", "debito"), [201, 200], "debito"), (("PUT", "debito"), ("POST", "debito"), [200, 200], "debito"),
])
async def test_duas_gravacoes_no_mesmo_pedido_ao_mesmo_tempo_deixam_um_so_pagamento_valendo(client, dono, caixa, primeira, segunda, situacoes, vale):
    pedido = await vender(client, dono, 700)
    if primeira[0] == "PUT":
        await pagar(client, dono, pedido, ("dinheiro", 700))

    respostas = await em_fila({"id": pedido}, *[pagar(client, dono, pedido, (forma, 700), metodo=metodo) for metodo, forma in (primeira, segunda)], tabela=Order)

    assert [resposta.status_code for resposta in respostas] == situacoes
    assert (await ver(client, dono, f"pedidos/{pedido}"))["pagamentos"] == [saida(vale, 700)]
    fechado = (await fechar(client, dono)).json()
    assert {forma: fechado[f"{forma}_centavos"] for forma in ("dinheiro", "pix", "debito", "credito")} == {"dinheiro": 0, "pix": 0, "debito": 0, "credito": 0} | {vale: 700}


@pytest.mark.parametrize("metodo", ["POST", "PUT"])
async def test_recusa_pagamento_fora_do_formato_sem_repetir_o_que_foi_enviado(client, dono, caixa, metodo):
    pedido, parte = await vender(client, dono, 700), {"forma": "dinheiro", "valor_centavos": 700}
    pago = (await pagar(client, dono, pedido, ("dinheiro", 700))).json() if metodo == "PUT" else await ver(client, dono, f"pedidos/{pedido}")
    errados = [{"partes": [{nome: conteudo for nome, conteudo in (parte | {campo: valor}).items() if conteudo is not FALTA}]} for campo, valores in RECUSADOS.items() for valor in valores]
    errados += [{"partes": partes} for partes in (None, FALTA, {}, "Zefa", [None])] + [{"partes": [parte], "total_centavos": 700}]
    # Aqui a soma bate: quem recusa é a parte de zero ou negativa.
    errados += [{"partes": [parte | {"valor_centavos": 700 - valor}, parte | {"valor_centavos": valor}]} for valor in (0, -1)]

    for errado in errados:
        resposta = await enviar(client, dono, f"pedidos/{pedido}/pagamento", metodo, **errado)
        assert resposta.status_code == 422 and "Zefa" not in resposta.text, errado
    assert await ver(client, dono, f"pedidos/{pedido}") == pago


async def test_vai_ate_dez_partes_e_os_valores_passam_do_que_cabe_na_coluna_comum(client, dono, caixa):
    pedido, caro = await vender(client, dono, 1100), await vender(client, dono, 99_999_999, 999)
    onze, dez = [await pagar(client, dono, pedido, *partes) for partes in ([("pix", 100)] * 11, [("pix", 100)] * 9 + [("pix", 200)])]
    assert (onze.status_code, dez.status_code, len(dez.json()["pagamentos"])) == (422, 201, 10)

    total, entregue = 99_999_999 * 999, 10**15 - 1
    pago = await pagar(client, dono, caro, ("dinheiro", total, entregue))
    assert (pago.status_code, pago.json()["pagamentos"]) == (201, [saida("dinheiro", total, entregue, entregue - total)])
    fechado = (await fechar(client, dono)).json()
    assert (fechado["dinheiro_centavos"], fechado["pix_centavos"], fechado["diferenca_centavos"]) == (total, 1100, -total)


async def test_o_pedido_de_outra_loja_nao_existe_para_quem_recebe(client, dono, outra_loja, caixa):
    pedido = await vender(client, dono, 700)
    await enviar(client, outra_loja, "caixa/abrir", fundo_centavos=0)

    # A mesma resposta do que não existe, ou de um número que nem cabe no banco: antes e depois de pago.
    for numero in (pedido, 999_999, 0, -1, 2**31, 10**30):
        for metodo in ("POST", "PUT"):
            recusa = await pagar(client, outra_loja, numero, ("pix", 700), metodo=metodo)
            assert (recusa.status_code, recusa.json()) == (404, {"detail": "Pedido não encontrado"}), numero
    pago = (await pagar(client, dono, pedido, ("pix", 700))).json()
    assert [(await pagar(client, outra_loja, pedido, (forma, 700), metodo=metodo)).status_code for forma, metodo in (("pix", "POST"), ("debito", "PUT"))] == [404, 404]
    assert await ver(client, dono, f"pedidos/{pedido}") == pago and (await fechar(client, outra_loja)).json()["pix_centavos"] == 0
