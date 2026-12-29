"""O caixa: abrir, sangria, suprimento e fechar. Valores em centavos. Enquanto ele está aberto, nenhuma resposta diz quanto deveria ter na gaveta."""
from datetime import UTC, datetime
from uuid import uuid4

import pytest
from sqlmodel import select

from app import database as app_database
from app.models import CashMovement, CashRegister, FormaPagamento, Payment, Perfil, Store, TipoMovimentoCaixa
from tests.ajudas import FALTA, criar_acesso, em_fila, enviar, fechar, pagar, vender, ver

FECHADO = "Este caixa já foi fechado com outro valor contado, e nada mudou. O dono vê o resultado na lista de fechamentos"
REPETIDO = "O primeiro envio deste lançamento já está gravado, e este, com outro conteúdo, não entrou. Se faltar algum valor, faça um lançamento novo"
SEM_CAIXA = "O caixa está fechado, e nada foi gravado. Abra o caixa e lance de novo"
SEM_DINHEIRO = "A sangria não foi gravada: não há esse dinheiro na gaveta. Confira o valor e lance de novo"
VALORES = (-1, 1.5, 1000.0, "1000", True, None, FALTA, 10**15, 10**30)
MOVIMENTO = {"identificador": str(uuid4()), "tipo": "suprimento", "valor_centavos": 1, "motivo": "Troco"}
# Cada rota: um corpo que ela aceita, o esperado no fechamento só com ele, e o que cada campo recusa. O texto pessoal nunca volta na resposta.
RECUSADOS = {
    "caixa/abrir": ({"fundo_centavos": 7}, 7, {"fundo_centavos": VALORES, "loja_id": (1,)}),
    "caixa/movimentos": (MOVIMENTO, 1001, {
        "identificador": ("", "x", 7, None, FALTA),
        "tipo": ("", "venda", None, FALTA), "valor_centavos": (0, *VALORES), "motivo": ("", "   ", "Zefa" * 51, "Zefa\x00", "Zefa\ud800", 7, None, FALTA), "usuario_id": (1,),
    }),
    "caixa/fechar": ({"caixa_id": 1, "contado_centavos": 0}, 1000, {"caixa_id": ("1", 1.0, True, None, FALTA), "contado_centavos": VALORES, "esperado_centavos": (0,)}),
}


async def abrir(client, quem, fundo: int = 0) -> int:
    """Abre o caixa e devolve o número dele."""
    return (await enviar(client, quem, "caixa/abrir", fundo_centavos=fundo)).json()["id"]


async def mover(client, quem, tipo: str, valor: int, motivo: str = "Banco", identificador: str | None = None):
    return await enviar(client, quem, "caixa/movimentos", identificador=identificador or str(uuid4()), tipo=tipo, valor_centavos=valor, motivo=motivo)


async def test_abre_um_caixa_so_e_a_consulta_diz_quem_abriu_quando_e_com_quanto(client, dono):
    atendente, antes = await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id), datetime.now(UTC)
    fechado = await client.get("/api/caixa", headers=dono.cabecalho)

    aberto = await enviar(client, atendente, "caixa/abrir", fundo_centavos=10_000)
    outro = await enviar(client, dono, "caixa/abrir", fundo_centavos=0)

    assert (fechado.status_code, fechado.json()) == (200, None)
    # Igualdade exata: nem a loja, nem quanto deveria ter na gaveta.
    assert (aberto.status_code, aberto.json()) == (201, {"id": 1, "aberto_em": aberto.json()["aberto_em"], "aberto_por": "atendente Lanchonete A", "fundo_centavos": 10_000})
    assert antes <= datetime.fromisoformat(aberto.json()["aberto_em"]) <= datetime.now(UTC)
    assert (outro.status_code, outro.json()) == (409, {"detail": "O caixa já está aberto, e nada mudou. Continue nele, ou feche antes de abrir outro"})
    assert await ver(client, dono, "caixa") == aberto.json()


async def test_um_dia_com_as_quatro_formas_troco_divisao_sangria_suprimento_e_correcao_fecha_com_a_conta_certa(client, dono):
    atendente, antes = await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id), datetime.now(UTC)
    aberto = (await enviar(client, atendente, "caixa/abrir", fundo_centavos=10_000)).json()
    pedidos = [await vender(client, dono, total) for total in (2200, 3500, 10_000, 1800, 1500, 900)]
    pagamentos = [[("dinheiro", 2200, 5000)], [("pix", 3500)], [("debito", 4000), ("credito", 3500), ("dinheiro", 2500, 3000)], [("dinheiro", 1800)], [("pix", 1500)]]
    recebidos = [await pagar(client, atendente, pedido, *partes) for pedido, partes in zip(pedidos, pagamentos, strict=False)]
    corrigidos = [await pagar(client, atendente, pedidos[3], ("credito", 1800), metodo="PUT"), await pagar(client, atendente, pedidos[4], ("dinheiro", 1500, 2000), metodo="PUT")]
    movidos = [await mover(client, atendente, "suprimento", 2000), await mover(client, atendente, "sangria", 6000)]
    assert [resposta.status_code for resposta in recebidos + corrigidos + movidos] == [201] * 5 + [200] * 2 + [201] * 2
    # O caixa aberto não aparece nos fechamentos: seria uma forma de ver o esperado antes de contar.
    assert await ver(client, dono, "caixas") == [] and await ver(client, dono, "caixa") == aberto

    fechado = await fechar(client, dono, 12_150)

    # Na gaveta: 10.000 do fundo + 2.200 + 2.500 + 1.500 em dinheiro + 2.000 do suprimento - 6.000 da sangria. O troco não entra: o que conta é o valor da parte.
    esperado = aberto | {
        "fechado_em": fechado.json()["fechado_em"], "fechado_por": "dono Lanchonete A", "contado_centavos": 12_150, "esperado_centavos": 12_200, "diferenca_centavos": -50,
        "dinheiro_centavos": 6200, "pix_centavos": 3500, "debito_centavos": 4000, "credito_centavos": 5300, "sangrias_centavos": 6000, "suprimentos_centavos": 2000, "pedidos_a_receber": 1,
        **{f"devolvido_{forma}_centavos": 0 for forma in FormaPagamento},
    }
    assert (fechado.status_code, fechado.json()) == (200, esperado)
    assert antes <= datetime.fromisoformat(esperado["aberto_em"]) < datetime.fromisoformat(esperado["fechado_em"]) <= datetime.now(UTC)
    assert await ver(client, dono, "caixa") is None and await ver(client, dono, "caixas") == [esperado]

    # O pedido que ficou a receber é pago no caixa seguinte, e o que já fechou continua como estava.
    await abrir(client, dono, 500)
    assert (await pagar(client, dono, pedidos[5], ("dinheiro", 900))).status_code == 201
    seguinte = (await fechar(client, dono, 1500)).json()
    assert [seguinte[campo] for campo in ("esperado_centavos", "diferenca_centavos", "dinheiro_centavos", "pix_centavos", "sangrias_centavos", "pedidos_a_receber")] == [1400, 100, 900, 0, 0, 0]
    assert await ver(client, dono, "caixas") == [seguinte, esperado]


async def test_sangria_vai_ate_o_dinheiro_da_gaveta_e_a_recusa_nao_diz_quanto_ha(client, dono):
    await abrir(client, dono, 1000)
    lanche, bolo = await vender(client, dono, 2200), await vender(client, dono, 5000)
    for pedido, *partes in ((lanche, ("dinheiro", 2200, 5000)), (bolo, ("pix", 5000))):
        await pagar(client, dono, pedido, *partes)

    # Nem o Pix, nem o dinheiro que voltou como troco estão na gaveta.
    demais, tudo, mais = [await mover(client, dono, "sangria", valor) for valor in (3201, 3200, 1)]

    assert [(resposta.status_code, resposta.json()) for resposta in (demais, mais)] == [(422, {"detail": SEM_DINHEIRO})] * 2 and tudo.status_code == 201
    # O suprimento volta a encher a gaveta.
    assert [(await mover(client, dono, tipo, 300)).status_code for tipo in ("suprimento", "sangria")] == [201, 201]
    # A correção diz a verdade mesmo depois da sangria: o esperado fica negativo, e a diferença aparece em vez de sumir.
    assert (await pagar(client, dono, lanche, ("pix", 2200), metodo="PUT")).status_code == 200
    fechado = (await fechar(client, dono)).json()
    assert (fechado["esperado_centavos"], fechado["diferenca_centavos"], fechado["sangrias_centavos"]) == (-2200, 2200, 3500)


async def test_movimento_guarda_o_motivo_quem_fez_e_quando_soma_ate_o_maior_valor_e_so_entra_com_o_caixa_aberto(client, dono):
    atendente, antes, maior = await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id), datetime.now(UTC), 10**15 - 1
    recusas = [await mover(client, dono, tipo, 100) for tipo in ("suprimento", "sangria")]
    caixa = await abrir(client, dono, maior)

    feitos = [(await mover(client, atendente, "sangria", 400, "  Pão ")).json(), (await mover(client, dono, "suprimento", maior, "x" * 200)).json(), (await mover(client, dono, "sangria", maior)).json()]

    fechado = (await fechar(client, dono)).json()
    recusas += [await mover(client, dono, tipo, 100) for tipo in ("suprimento", "sangria")]
    assert [(resposta.status_code, resposta.json()) for resposta in recusas] == [(409, {"detail": SEM_CAIXA})] * 4
    assert [fechado[campo] for campo in ("esperado_centavos", "diferenca_centavos", "suprimentos_centavos", "sangrias_centavos")] == [maior - 400, 400 - maior, maior, maior + 400]
    esperados = [("sangria", 400, "Pão", atendente, "atendente"), ("suprimento", maior, "x" * 200, dono, "dono"), ("sangria", maior, "Banco", dono, "dono")]
    assert feitos == [{"id": numero, "tipo": tipo, "valor_centavos": valor, "motivo": motivo, "registrado_por": f"{perfil} Lanchonete A", "criado_em": feitos[numero - 1]["criado_em"]} for numero, (tipo, valor, motivo, _, perfil) in enumerate(esperados, start=1)]
    async with app_database.async_session_maker() as session:
        guardados = (await session.exec(select(CashMovement).order_by(CashMovement.id))).all()
    assert [(linha.caixa_id, linha.tipo, linha.valor_centavos, linha.motivo, linha.usuario_id) for linha in guardados] == [(caixa, tipo, valor, motivo, quem.usuario_id) for tipo, valor, motivo, quem, _ in esperados]
    assert all(antes <= linha.criado_em <= datetime.now(UTC) for linha in guardados)


async def test_o_movimento_reenviado_entra_uma_vez_so_e_responde_ate_com_o_caixa_ja_fechado(client, dono, outra_loja):
    atendente, numero, caixa = await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id), str(uuid4()), {"id": await abrir(client, dono, 1000)}

    # Ao mesmo tempo: a segunda é a mesma sangria; a terceira é outra, e não há mais dinheiro para ela.
    feito, *repetidos, demais = await em_fila(caixa, *[mover(client, dono, "sangria", 600, identificador=enviado) for enviado in (numero, numero, None)], tabela=CashRegister)
    outros = [await mover(client, dono, *outro, numero) for outro in (("suprimento", 600, "Banco"), ("sangria", 300, "Banco"), ("sangria", 600, "Pão"))]
    assert (await fechar(client, dono)).json()["esperado_centavos"] == 400
    repetidos.append(await mover(client, atendente, "sangria", 600, " Banco ", numero))
    await abrir(client, dono, 1000)
    repetidos.append(await mover(client, dono, "sangria", 600, identificador=numero))

    assert (feito.status_code, demais.status_code) == (201, 422) and [(resposta.status_code, resposta.json()) for resposta in repetidos] == [(200, feito.json())] * 3
    assert [(resposta.status_code, resposta.json()) for resposta in outros] == [(409, {"detail": REPETIDO})] * 3
    assert (await fechar(client, dono)).json()["esperado_centavos"] == 1000
    # O identificador que uma loja já usou é livre para a outra.
    await abrir(client, outra_loja, 1000)
    assert (await mover(client, outra_loja, "sangria", 600, identificador=numero)).status_code == 201


async def test_o_fechamento_reenviado_devolve_o_guardado_e_nao_fecha_o_caixa_seguinte(client, dono, outra_loja):
    atendente, caixa = await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id), await abrir(client, dono, 100)
    fechado, seguinte = (await fechar(client, dono, 90)).json(), await abrir(client, dono, 700)

    repetido, outro = [await fechar(client, atendente, contado, caixa) for contado in (90, 700)]
    # O de outra loja recebe a mesma resposta do que não existe, ou de um número que nem cabe no banco.
    alheios = [await fechar(client, quem, 90, numero) for quem, numero in ((outra_loja, caixa), (outra_loja, seguinte), (dono, 999_999), (dono, 0), (dono, 10**30))]

    assert (repetido.status_code, repetido.json(), outro.status_code, outro.json()) == (200, fechado, 409, {"detail": FECHADO})
    assert [(resposta.status_code, resposta.json()) for resposta in alheios] == [(404, {"detail": "Caixa não encontrado"})] * 5
    assert (await ver(client, dono, "caixa"))["id"] == seguinte and await ver(client, dono, "caixas") == [fechado]


async def test_abrir_ou_fechar_duas_vezes_ao_mesmo_tempo_so_vale_uma(client, dono):
    abertos = await em_fila({"id": dono.loja_id}, *[enviar(client, dono, "caixa/abrir", fundo_centavos=fundo) for fundo in (100, 200)], tabela=Store)
    assert [resposta.status_code for resposta in abertos] == [201, 409] and (await ver(client, dono, "caixa"))["fundo_centavos"] == 100

    fechados = await em_fila(abertos[0].json(), *[fechar(client, dono, contado) for contado in (100, 999, 100)], tabela=CashRegister)
    assert [resposta.status_code for resposta in fechados] == [200, 409, 200] and await ver(client, dono, "caixas") == [fechados[0].json()]


@pytest.mark.parametrize("entra", [True, False])
@pytest.mark.parametrize(("acao", "aceito", "na_gaveta"), [("receber", 201, 1400), ("corrigir", 200, 1300), ("sangria", 201, 900)])
async def test_o_que_chega_junto_com_o_fechamento_entra_na_conta_ou_e_recusado(client, dono, acao, aceito, na_gaveta, entra):
    caixa, pago, novo = {"id": await abrir(client, dono, 1000)}, await vender(client, dono, 300), await vender(client, dono, 400)
    await pagar(client, dono, pago, ("pix", 300))
    acoes = {"receber": lambda: pagar(client, dono, novo, ("dinheiro", 400)), "corrigir": lambda: pagar(client, dono, pago, ("dinheiro", 300), metodo="PUT"), "sangria": lambda: mover(client, dono, "sangria", 100)}

    # Quem chega primeiro na fila do caixa grava primeiro.
    if entra:
        gravado, fechado = await em_fila(caixa, acoes[acao](), fechar(client, dono), tabela=CashRegister)
    else:
        fechado, gravado = await em_fila(caixa, fechar(client, dono), acoes[acao](), tabela=CashRegister)

    assert (gravado.status_code, fechado.status_code, fechado.json()["esperado_centavos"]) == ((aceito, 200, na_gaveta) if entra else (409, 200, 1000))
    # O pedido recusado continua a receber, e o pagamento que não pôde ser corrigido continua como era.
    pedidos = [await ver(client, dono, f"pedidos/{numero}") for numero in (pago, novo)]
    assert pedidos[0]["pagamentos"][0]["forma"] == ("dinheiro" if entra and acao == "corrigir" else "pix")
    assert pedidos[1]["pagamento"] == ("pago" if entra and acao == "receber" else "a_receber")


@pytest.mark.parametrize(("perfil", "esperadas"), [(Perfil.DONO, [201, 200, 201, 201, 200, 200, 200]), (Perfil.ATENDENTE, [201, 200, 201, 201, 200, 200, 403]), (Perfil.COZINHA, [403] * 7)])
async def test_dono_e_atendente_usam_o_caixa_so_o_dono_ve_os_fechamentos_e_a_cozinha_nada(client, dono, perfil, esperadas):
    quem = dono if perfil is Perfil.DONO else await criar_acesso("Lanchonete A", perfil, dono.loja_id)
    desativado = await criar_acesso("Lanchonete A", Perfil.DONO, dono.loja_id, ativo=False)
    pedido, parte = await vender(client, dono, 700), {"partes": [{"forma": "pix", "valor_centavos": 700}]}
    rotas = [("POST", "caixa/abrir", {"fundo_centavos": 0}), ("GET", "caixa", {}), ("POST", "caixa/movimentos", MOVIMENTO), ("POST", f"pedidos/{pedido}/pagamento", parte)]
    rotas += [("PUT", f"pedidos/{pedido}/pagamento", parte), ("POST", "caixa/fechar", {"caixa_id": 1, "contado_centavos": 0}), ("GET", "caixas", {})]

    for metodo, rota, corpo in rotas:
        assert [(await client.request(metodo, f"/api/{rota}", json=corpo, headers=cabecalho)).status_code for cabecalho in ({}, desativado.cabecalho)] == [401, 401], rota
    assert [(await enviar(client, quem, rota, metodo, **corpo)).status_code for metodo, rota, corpo in rotas] == esperadas


async def test_cada_loja_tem_o_seu_caixa_e_nada_de_uma_entra_na_conta_da_outra(client, dono, outra_loja):
    caixa, pedido, alheio = await abrir(client, dono, 1000), await vender(client, dono, 700), await vender(client, outra_loja, 900)
    # Para a outra loja não há caixa aberto: nem para ver, nem para receber, mover ou fechar.
    assert await ver(client, outra_loja, "caixa") is None
    recusas = [await pagar(client, outra_loja, alheio, ("dinheiro", 900)), await mover(client, outra_loja, "suprimento", 100), await fechar(client, outra_loja, 0, caixa)]
    assert [resposta.status_code for resposta in recusas] == [409, 409, 404]
    assert await abrir(client, outra_loja, 50) != caixa and (await ver(client, dono, "caixa"))["fundo_centavos"] == 1000
    await pagar(client, dono, pedido, ("dinheiro", 700))
    # Linhas de outra loja neste caixa só existiriam por defeito.
    async with app_database.async_session_maker() as session:
        fixos = {"loja_id": outra_loja.loja_id, "caixa_id": caixa, "usuario_id": outra_loja.usuario_id, "valor_centavos": 5000}
        session.add_all([Payment(**fixos, pedido_id=alheio, forma=FormaPagamento.DINHEIRO), CashMovement(**fixos, identificador=uuid4(), tipo=TipoMovimentoCaixa.SUPRIMENTO, motivo="x")])
        await session.commit()

    fechado = (await fechar(client, dono, 1700)).json()

    assert [fechado[campo] for campo in ("esperado_centavos", "dinheiro_centavos", "suprimentos_centavos", "pedidos_a_receber")] == [1700, 700, 0, 0]
    assert await ver(client, outra_loja, "caixas") == [] and (await ver(client, outra_loja, "caixa"))["fundo_centavos"] == 50
    assert (await fechar(client, outra_loja, 50)).json()["pedidos_a_receber"] == 1


async def test_a_lista_traz_os_trinta_ultimos_fechamentos_do_mais_novo_para_o_mais_antigo(client, dono):
    fechados = []
    for contado in range(31):
        await abrir(client, dono)
        fechados.append((await fechar(client, dono, contado)).json())

    lista = await ver(client, dono, "caixas")

    assert lista == fechados[:0:-1] and [fechamento["diferenca_centavos"] for fechamento in lista] == list(range(30, 0, -1))


@pytest.mark.parametrize("rota", RECUSADOS)
async def test_recusa_o_que_vem_fora_do_formato_e_nada_e_gravado(client, dono, rota):
    certo, esperado, campos = RECUSADOS[rota]
    if rota != "caixa/abrir":
        await abrir(client, dono, 1000)

    for campo, valor in [(campo, valor) for campo, valores in campos.items() for valor in valores]:
        resposta = await enviar(client, dono, rota, **certo | {campo: valor})
        assert resposta.status_code == 422 and "Zefa" not in resposta.text, (campo, valor)

    # O corpo de exemplo entra, e é o único que conta: nenhum dos recusados abriu, moveu nem fechou o caixa.
    aceito = await enviar(client, dono, rota, **certo)
    fechado = aceito if rota == "caixa/fechar" else await fechar(client, dono)
    assert (aceito.is_success, fechado.json()["esperado_centavos"]) == (True, esperado)
