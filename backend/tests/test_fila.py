"""A fila, o andamento do pedido e as listas: do dia e a receber. O x-bacon custa R$ 22,00 e o bacon extra, R$ 5,00; o refrigerante custa R$ 7,00."""
import time
from datetime import UTC, datetime, timedelta

import pytest
from sqlmodel import select

from app import database as app_database
from app.models import Order, OrderStep, Perfil
from tests.ajudas import CLIENTE, ENDERECO, anotar_consultas, cancelar, criar_acesso, em_fila, enviar, fechar, gravar, montar_lanchonete, pagar, pedir, vender, ver

MEIO_DIA = datetime(2026, 3, 10, 15, tzinfo=UTC)
# Como chegar a cada situação, a partir do pedido que acabou de entrar.
CHEGAR = {"na_fila": (), "pronto": ("pronto",), "entregue": ("pronto", "entregue"), "cancelado": ("cancelar",)}
ENTREGUE, CANCELADO = "Este pedido já foi entregue, e nada mudou", "Este pedido foi cancelado, e nada mudou"


@pytest.fixture
def acertar_relogio(monkeypatch):
    """Para o relógio das regras tantos minutos depois do meio-dia de Brasília, com o servidor no fuso de Tóquio."""
    def acertar(minutos: float) -> None:
        for modulo in ("pedidos", "fila"):
            servidor.setattr(f"app.services.{modulo}.agora", lambda: MEIO_DIA + timedelta(minutes=minutos))

    with monkeypatch.context() as servidor:
        servidor.setenv("TZ", "Asia/Tokyo")
        time.tzset()
        yield acertar
    time.tzset()


async def andar(client, quem, pedido: int, *acoes: str) -> list:
    return [await (cancelar(client, quem, pedido) if acao == "cancelar" else enviar(client, quem, f"pedidos/{pedido}/{acao}")) for acao in acoes]


async def passos(pedido: int) -> list[OrderStep]:
    """O que ficou guardado do andamento, na ordem em que aconteceu."""
    async with app_database.async_session_maker() as session:
        return list((await session.exec(select(OrderStep).where(OrderStep.pedido_id == pedido).order_by(OrderStep.id))).all())


async def test_a_fila_traz_os_prontos_depois_os_atrasados_e_depois_os_mais_antigos(client, dono, acertar_relogio):
    refri, numeros = (await gravar(client, dono, "produtos")).json(), {}
    # Gravados fora da ordem da hora. O atraso da loja é de 15 minutos: aos 25, o de 10 acabou de atrasar, e ao de 10 e pouco falta um segundo.
    entradas = {"no prazo": 10 + 1 / 60, "novo": 24.5, "pronto novo": 20, "atrasado": 10, "entregue": 1, "pronto velho": 2, "mais atrasado": 0, "cancelado": 3}
    for nome, minuto in entradas.items():
        acertar_relogio(minuto)
        numeros[nome] = (await gravar(client, dono, **pedir(700, (refri, 1), nome=nome))).json()["id"]
    for nome, acao in (("pronto novo", "pronto"), ("pronto velho", "pronto"), ("entregue", "entregue"), ("cancelado", "cancelar")):
        assert [resposta.status_code for resposta in await andar(client, dono, numeros[nome], acao)] == [200]
    acertar_relogio(25)

    fila = await ver(client, dono, "fila")

    # O pronto não atrasa mais, por antigo que seja.
    esperados = [("pronto velho", 23, False), ("pronto novo", 5, False), ("mais atrasado", 25, True), ("atrasado", 15, True), ("no prazo", 14, False), ("novo", 0, False)]
    assert [(pedido["nome"], pedido["minutos"], pedido["atrasado"]) for pedido in fila] == esperados
    # Quem diz o que é atraso é a loja, e quem volta do pronto volta a contar desde que entrou.
    await client.put("/api/loja", json={"nome": "Lanchonete A", "minutos_atraso": 23}, headers=dono.cabecalho)
    await andar(client, dono, numeros["pronto velho"], "desfazer-pronto")
    assert [pedido["nome"] for pedido in await ver(client, dono, "fila") if pedido["atrasado"]] == ["mais atrasado", "pronto velho"]


async def test_a_fila_diz_o_que_preparar_e_so_o_balcao_ve_dinheiro_telefone_e_endereco(client, dono, acertar_relogio):
    acertar_relogio(0)
    cardapio, cliente = await montar_lanchonete(client, dono), (await gravar(client, dono, "clientes")).json()
    refri = (await gravar(client, dono, "produtos")).json()
    xbacon = (cardapio["xbacon"], 2, {"remocoes": ["sem cebola"], "adicionais": ["Bacon extra"], "observacao": "bem passado"})
    await gravar(client, dono, **pedir(6100, xbacon, (refri, 1), tipo="entrega", cliente_id=cliente["id"], endereco=ENDERECO))
    await gravar(client, dono, **pedir(700, (refri, 1), nome="Ana", mesa="4"))
    await enviar(client, dono, "caixa/abrir", fundo_centavos=0)
    await pagar(client, dono, 2, ("pix", 700))
    await andar(client, dono, 2, "pronto")

    lata = {"nome": "Refrigerante lata", "unidades": 1, "remocoes": [], "adicionais": [], "observacao": ""}
    lanche = {"nome": "X-bacon", "unidades": 2, "remocoes": ["sem cebola"], "adicionais": ["Bacon extra"], "observacao": "bem passado"}
    para_a_cozinha = [
        {"id": 2, "numero": 2, "tipo": "balcao", "nome": "Ana", "mesa": "4", "preparo": "pronto", "minutos": 0, "atrasado": False, "itens": [lata]},
        {"id": 1, "numero": 1, "tipo": "entrega", "nome": CLIENTE["nome"], "mesa": None, "preparo": "na_fila", "minutos": 0, "atrasado": False, "itens": [lanche, lata]},
    ]
    do_balcao = [{"total_centavos": 700, "pagamento": "pago", "telefone": None, "endereco": None}, {"total_centavos": 6100, "pagamento": "a_receber", "telefone": CLIENTE["telefone"], "endereco": ENDERECO}]
    cozinha, atendente = [await criar_acesso("Lanchonete A", perfil, dono.loja_id) for perfil in (Perfil.COZINHA, Perfil.ATENDENTE)]
    # Igualdade exata: para a cozinha os campos do balcão nem existem.
    assert await ver(client, cozinha, "fila") == para_a_cozinha
    assert [await ver(client, quem, "fila") for quem in (dono, atendente)] == [[pedido | campos for pedido, campos in zip(para_a_cozinha, do_balcao, strict=True)]] * 2


async def test_a_fila_e_as_listas_fazem_as_mesmas_consultas_com_um_pedido_ou_com_varios(client, dono, engine):
    cozinha, comandos, contas = await criar_acesso("Lanchonete A", Perfil.COZINHA, dono.loja_id), anotar_consultas(engine), []
    for quantos in (1, 7):
        for _ in range(quantos):
            pedido = await vender(client, dono, 700)
        # Também o pronto e, só no dia, o cancelado.
        await andar(client, dono, pedido, "pronto")
        await andar(client, dono, await vender(client, dono, 700), "cancelar")
        for quem, rota in ((dono, "fila"), (cozinha, "fila"), (dono, "pedidos"), (dono, "pedidos/a-receber")):
            comandos.clear()
            assert len(await ver(client, quem, rota)) >= quantos
            contas.append(len(comandos))

    assert contas[:4] == contas[4:] and max(contas[:2]) == 4


@pytest.mark.parametrize(("situacao", "acao", "fica", "recusa"), [
    ("na_fila", "pronto", "pronto", None), ("pronto", "pronto", "pronto", None), ("entregue", "pronto", "entregue", ENTREGUE), ("cancelado", "pronto", "cancelado", CANCELADO),
    ("na_fila", "desfazer-pronto", "na_fila", None), ("pronto", "desfazer-pronto", "na_fila", None), ("entregue", "desfazer-pronto", "entregue", ENTREGUE), ("cancelado", "desfazer-pronto", "cancelado", CANCELADO),
    ("na_fila", "entregue", "entregue", None), ("pronto", "entregue", "entregue", None), ("entregue", "entregue", "entregue", None), ("cancelado", "entregue", "cancelado", CANCELADO),
])
async def test_o_pedido_so_anda_pelos_caminhos_que_existem_e_fica_guardado_quem_e_quando(client, dono, situacao, acao, fica, recusa):
    atendente, pedido = await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id), await vender(client, dono, 700)
    await andar(client, dono, pedido, *CHEGAR[situacao])
    antes, instante = await passos(pedido), datetime.now(UTC)

    resposta, = await andar(client, atendente, pedido, acao)

    assert (resposta.status_code, resposta.json()) == ((409, {"detail": recusa}) if recusa else (200, {"id": pedido, "numero": 1, "preparo": fica}))
    assert (await ver(client, dono, f"pedidos/{pedido}"))["preparo"] == fica
    # Só o que mudou a situação ganha linha.
    novos = (await passos(pedido))[len(antes):]
    assert [(passo.loja_id, passo.preparo, passo.usuario_id) for passo in novos] == ([(dono.loja_id, fica, atendente.usuario_id)] if fica != situacao else [])
    assert all(instante <= passo.criado_em <= datetime.now(UTC) for passo in novos)


async def test_o_pedido_entregue_sem_pagar_sai_da_fila_e_continua_a_receber_ate_ser_pago_ou_cancelado(client, dono):
    entregue, na_fila, cancelado = [await vender(client, dono, valor) for valor in (700, 800, 900)]
    await andar(client, dono, entregue, "entregue")
    await andar(client, dono, cancelado, "cancelar")

    assert [pedido["id"] for pedido in await ver(client, dono, "fila")] == [na_fila]
    # O mais antigo primeiro, com o pedido inteiro. O que o fechamento conta é esta mesma lista.
    a_receber = await ver(client, dono, "pedidos/a-receber")
    assert a_receber == [await ver(client, dono, f"pedidos/{numero}") for numero in (entregue, na_fila)]
    await enviar(client, dono, "caixa/abrir", fundo_centavos=0)
    assert (await fechar(client, dono)).json()["pedidos_a_receber"] == 2
    await enviar(client, dono, "caixa/abrir", fundo_centavos=0)
    assert (await pagar(client, dono, entregue, ("dinheiro", 700))).status_code == 201
    assert [pedido["id"] for pedido in await ver(client, dono, "pedidos/a-receber")] == [na_fila]


async def test_a_lista_traz_os_pedidos_de_um_dia_do_mais_novo_ao_mais_antigo_e_sem_dia_vale_hoje_em_brasilia(client, dono, acertar_relogio):
    refri, criados = (await gravar(client, dono, "produtos")).json(), []
    # Meia-noite em Brasília é doze horas depois do meio-dia; em UTC o dia já virou três horas antes.
    for minutos in (0, 60, 719, 720):
        acertar_relogio(minutos)
        criados.append((await gravar(client, dono, **pedir(700, (refri, 1)))).json()["id"])
    await andar(client, dono, criados[1], "cancelar")
    primeiro, cancelado, terceiro, seguinte = [await ver(client, dono, f"pedidos/{numero}") for numero in criados]

    assert await ver(client, dono, "pedidos") == [seguinte]
    acertar_relogio(719)
    assert await ver(client, dono, "pedidos") == await ver(client, dono, "pedidos?dia=2026-03-10") == [terceiro, cancelado, primeiro]
    assert await ver(client, dono, "pedidos?dia=2026-03-11") == [seguinte] and await ver(client, dono, "pedidos?dia=2026-03-09") == []
    assert (primeiro["cancelamento"], cancelado["cancelamento"]["motivo"], cancelado["cancelamento"]["cancelado_por"]) == (None, "Desistiu", "dono Lanchonete A")
    for errado in ("", "ontem", "10/03/2026", "2026-02-30"):
        assert (await client.get("/api/pedidos", params={"dia": errado}, headers=dono.cabecalho)).status_code == 422, errado


@pytest.mark.parametrize(("perfil", "esperadas"), [(Perfil.DONO, [200] * 8), (Perfil.ATENDENTE, [200] * 8), (Perfil.COZINHA, [200] * 3 + [403] * 5)])
async def test_a_cozinha_so_ve_a_fila_e_marca_o_pronto_e_o_balcao_faz_tudo(client, dono, perfil, esperadas):
    quem, pedido = dono if perfil is Perfil.DONO else await criar_acesso("Lanchonete A", perfil, dono.loja_id), await vender(client, dono, 700)
    rotas = [("GET", "fila"), ("POST", f"pedidos/{pedido}/pronto"), ("POST", f"pedidos/{pedido}/desfazer-pronto"), ("POST", f"pedidos/{pedido}/entregue"), ("GET", "pedidos"), ("GET", "pedidos?dia=2026-03-10"), ("GET", "pedidos/a-receber"), ("POST", f"pedidos/{pedido}/cancelar")]
    corpo = {"motivo": "Desistiu", "lanche_feito": False}

    assert [(await client.request(metodo, f"/api/{rota}", json=corpo)).status_code for metodo, rota in rotas] == [401] * 8
    assert [(await client.request(metodo, f"/api/{rota}", json=corpo, headers=quem.cabecalho)).status_code for metodo, rota in rotas] == esperadas
    assert (await ver(client, dono, f"pedidos/{pedido}"))["preparo"] == ("na_fila" if perfil is Perfil.COZINHA else "cancelado")


async def test_o_pedido_de_uma_loja_nao_existe_para_a_outra(client, dono, outra_loja):
    pedido, dela = await vender(client, dono, 700), await vender(client, outra_loja, 900)
    await client.put("/api/loja", json={"nome": "Mercearia B", "minutos_atraso": 1}, headers=outra_loja.cabecalho)
    antes = await ver(client, dono, f"pedidos/{pedido}")

    # A mesma resposta do que não existe, ou de um número que nem cabe no banco.
    for numero in (pedido, 999_999, 0, -1, 2**31, 10**30):
        for resposta in await andar(client, outra_loja, numero, "pronto", "desfazer-pronto", "entregue", "cancelar"):
            assert (resposta.status_code, resposta.json()) == (404, {"detail": "Pedido não encontrado"}), numero
    assert await ver(client, dono, f"pedidos/{pedido}") == antes
    for rota in ("fila", "pedidos", "pedidos/a-receber"):
        assert [[visto["id"] for visto in await ver(client, quem, rota)] for quem in (dono, outra_loja)] == [[pedido], [dela]], rota


@pytest.mark.parametrize(("acoes", "situacoes", "fica"), [
    (("pronto", "pronto"), [200, 200], ["pronto"]), (("entregue", "pronto"), [200, 409], ["entregue"]), (("pronto", "entregue"), [200, 200], ["pronto", "entregue"]),
    (("pronto", "cancelar"), [200, 200], ["pronto", "cancelado"]), (("cancelar", "pronto"), [200, 409], ["cancelado"]),
])
async def test_duas_mudancas_ao_mesmo_tempo_no_mesmo_pedido_acontecem_uma_depois_da_outra(client, dono, acoes, situacoes, fica):
    pedido = await vender(client, dono, 700)

    respostas = await em_fila({"id": pedido}, *[andar(client, dono, pedido, acao) for acao in acoes], tabela=Order)

    assert [resposta.status_code for resposta, in respostas] == situacoes
    assert [passo.preparo for passo in await passos(pedido)] == fica and (await ver(client, dono, f"pedidos/{pedido}"))["preparo"] == fica[-1]
