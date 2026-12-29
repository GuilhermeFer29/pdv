"""Cancelar um pedido: quem pode, o que volta ao estoque e o que volta ao cliente. O x-bacon custa R$ 22,00 e gasta pão, hambúrguer e bacon. Estoque em milésimos, dinheiro em centavos."""
import asyncio
from datetime import UTC, datetime
from threading import Event
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlmodel import select

from app import database as app_database
from app.models import CashMovement, CashRegister, Order, OrderStep, Payment, Perfil, User
from tests.ajudas import FALTA, SENHA, cancelar, criar_acesso, desativar, em_fila, enviar, fechar, gravar, lancar, montar_lanchonete, pagar, pedir, vender, ver

ERRADA = "Zefa-outra-senha"
JA_CANCELADO = "Este pedido já foi cancelado, e nada mudou: o dinheiro e o estoque voltam uma vez só"
PRECISA_DA_SENHA = "Este pedido já foi pago, e não foi cancelado. Peça a senha do dono para cancelar e devolver o dinheiro"
SENHA_ERRADA = "O pedido não foi cancelado: a senha não confere com a de um dono desta loja. Confira a senha, e o e-mail se ele foi enviado, e tente de novo"
QUAL_DONO = "O pedido não foi cancelado: esta loja tem mais de um dono. Envie também o e-mail do dono que digitou a senha"
CAIXA_FECHADO = "O caixa está fechado, e o pedido não foi cancelado: o dinheiro do cliente sai do caixa aberto. Abra o caixa e cancele de novo"
SEM_DINHEIRO = "O pedido não foi cancelado: não há na gaveta o dinheiro para devolver ao cliente. Lance um suprimento e cancele de novo"
FORMAS = ("dinheiro", "pix", "debito", "credito")


@pytest.fixture
async def atendente(client, dono):
    return await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id)


@pytest.fixture
async def cardapio(client, dono) -> dict[str, dict]:
    """A lanchonete com pão e bacon já contados. O hambúrguer nunca foi: vende sem linha no livro."""
    itens = await montar_lanchonete(client, dono)
    for chave, quantidade in (("pao", 10_000), ("bacon", 1000)):
        await lancar(client, dono, "contagens", itens[chave], quantidade)
    return itens


async def abrir(client, quem, fundo: int = 0) -> dict:
    return (await enviar(client, quem, "caixa/abrir", fundo_centavos=fundo)).json()


async def mover(client, quem, tipo: str, valor: int):
    return await enviar(client, quem, "caixa/movimentos", identificador=str(uuid4()), tipo=tipo, valor_centavos=valor, motivo="Banco")


async def vender_lanche(client, quem, cardapio, *partes: tuple, unidades: int = 1, **campos) -> int:
    """Registra um pedido de x-bacon e, com as partes, recebe."""
    pedido = (await gravar(client, quem, **pedir(2200 * unidades, (cardapio["xbacon"], unidades), **campos))).json()["id"]
    assert not partes or (await pagar(client, quem, pedido, *partes)).status_code == 201
    return pedido


async def saldos(client, quem) -> dict[str, int]:
    return {linha["nome"]: linha["saldo"] for linha in await ver(client, quem, "estoque/saldos") if linha["situacao"] != "sem_contagem"}


async def livro(client, quem, pedido: int) -> list[tuple]:
    """O que o pedido escreveu no estoque, na ordem em que entrou."""
    return [(linha["tipo"], linha["produto_id"], linha["quantidade"], linha["motivo"], linha["usuario_id"]) for linha in reversed(await ver(client, quem, "estoque/movimentos")) if linha["pedido_id"] == pedido]


async def guardado(tabela) -> list[dict]:
    async with app_database.async_session_maker() as session:
        return [linha.model_dump() for linha in (await session.exec(select(tabela).order_by(tabela.id))).all()]


def recusas(respostas: list) -> list[tuple[int, str]]:
    return [(resposta.status_code, resposta.json()["detail"]) for resposta in respostas]


async def test_sem_o_lanche_feito_volta_o_que_o_pedido_tirou_mesmo_com_a_receita_e_a_categoria_trocadas(client, dono, atendente, cardapio):
    pedido, outro = [await vender_lanche(client, dono, cardapio, unidades=unidades, nome="Ana") for unidades in (2, 1)]
    antes, instante = await ver(client, dono, f"pedidos/{pedido}"), datetime.now(UTC)
    # Hoje o x-bacon leva só três pães, e o bacon está numa categoria que não controla estoque.
    receita = [{"ingrediente_id": cardapio["pao"]["id"], "quantidade": 3000}]
    livres = (await gravar(client, dono, "categorias", nome="Livres", controla_estoque=False)).json()["id"]
    for chave, campos in (("xbacon", {"receita": receita}), ("bacon", {"categoria_id": livres})):
        assert (await gravar(client, dono, f"produtos/{cardapio[chave]['id']}", **cardapio[chave] | campos)).status_code == 200

    cancelado = await cancelar(client, atendente, pedido, False, "  Cliente desistiu ")

    pao, bacon = cardapio["pao"]["id"], cardapio["bacon"]["id"]
    assert await livro(client, dono, pedido) == [("venda", pao, -2000, "", dono.usuario_id), ("venda", bacon, -100, "", dono.usuario_id), ("cancelamento", pao, 2000, "Cliente desistiu", atendente.usuario_id), ("cancelamento", bacon, 100, "Cliente desistiu", atendente.usuario_id)]
    assert await livro(client, dono, outro) == [("venda", pao, -1000, "", dono.usuario_id), ("venda", bacon, -50, "", dono.usuario_id)]
    assert await saldos(client, dono) == {"Pão": 9000}
    # Igualdade exata: o resto do pedido continua como era.
    cancelamento = {"motivo": "Cliente desistiu", "lanche_feito": False, "cancelado_por": "atendente Lanchonete A", "autorizado_por": None, "cancelado_em": cancelado.json()["cancelamento"]["cancelado_em"]}
    assert (cancelado.status_code, cancelado.json()) == (200, antes | {"preparo": "cancelado", "cancelamento": cancelamento})
    assert instante <= datetime.fromisoformat(cancelamento["cancelado_em"]) <= datetime.now(UTC)
    assert await ver(client, dono, f"pedidos/{pedido}") == cancelado.json() and await guardado(CashMovement) == []


async def test_com_o_lanche_feito_o_saldo_nao_volta_e_o_livro_desfaz_a_venda_e_lanca_a_perda(client, dono, atendente, cardapio):
    pedido = await vender_lanche(client, dono, cardapio)
    assert (await enviar(client, dono, f"pedidos/{pedido}/entregue")).status_code == 200

    # Pedido entregue também se cancela.
    cancelado = await cancelar(client, atendente, pedido, True, "Veio errado")

    assert (cancelado.status_code, cancelado.json()["cancelamento"]["lanche_feito"]) == (200, True)
    saidas = [(cardapio["pao"]["id"], 1000), (cardapio["bacon"]["id"], 50)]
    esperadas = [("venda", produto, -quantidade, "", dono.usuario_id) for produto, quantidade in saidas]
    esperadas += [(tipo, produto, sinal * quantidade, "Veio errado", atendente.usuario_id) for tipo, sinal in (("cancelamento", 1), ("perda", -1)) for produto, quantidade in saidas]
    assert await livro(client, dono, pedido) == esperadas and await saldos(client, dono) == {"Pão": 9000, "Bacon": 950}


async def test_o_dinheiro_sai_do_caixa_aberto_agora_na_mesma_forma_e_nada_do_que_ja_fechou_muda(client, dono, cardapio):
    await abrir(client, dono, 1000)
    pedido = await vender_lanche(client, dono, cardapio, ("pix", 2200))
    # A parte trocada na correção não volta: só as que valem.
    await pagar(client, dono, pedido, ("dinheiro", 700, 1000), ("pix", 600), ("debito", 500), ("credito", 400), metodo="PUT")
    fechado = (await fechar(client, dono, 1700)).json()
    pagamentos, aberto = await guardado(Payment), await abrir(client, dono, 1000)
    outro = await vender_lanche(client, dono, cardapio, ("dinheiro", 2200))

    cancelado = await cancelar(client, dono, pedido, motivo="Atrasou")

    assert (cancelado.status_code, cancelado.json()["pagamento"], len(cancelado.json()["pagamentos"])) == (200, "pago", 4)
    devolvidas = [(linha["loja_id"], linha["caixa_id"], linha["tipo"], linha["forma"], linha["valor_centavos"], linha["pedido_id"], linha["motivo"], linha["usuario_id"]) for linha in await guardado(CashMovement)]
    assert devolvidas == [(dono.loja_id, aberto["id"], "devolucao", forma, valor, pedido, "Atrasou", dono.usuario_id) for forma, valor in zip(FORMAS, (700, 600, 500, 400), strict=True)]
    # Na gaveta: 1.000 do fundo + 2.200 do outro - 700 devolvidos. O Pix e o cartão não saem dela, e a sangria já conta com a devolução.
    assert [(await mover(client, dono, "sangria", valor)).status_code for valor in (2501, 2400)] == [422, 201]
    seguinte = (await fechar(client, dono, 100)).json()
    assert [seguinte[campo] for campo in ("esperado_centavos", "diferenca_centavos", "dinheiro_centavos", "sangrias_centavos", "suprimentos_centavos")] == [100, 0, 2200, 2400, 0]
    assert [[fechamento[f"devolvido_{forma}_centavos"] for forma in FORMAS] for fechamento in (seguinte, fechado)] == [[700, 600, 500, 400], [0] * 4]
    assert await ver(client, dono, "caixas") == [seguinte, fechado]
    assert (await guardado(Payment))[:len(pagamentos)] == pagamentos and (await ver(client, dono, f"pedidos/{outro}"))["cancelamento"] is None


async def test_o_pedido_pago_precisa_de_caixa_aberto_e_de_dinheiro_na_gaveta_e_a_recusa_nao_muda_nada(client, dono, cardapio):
    await abrir(client, dono)
    em_dinheiro, no_pix = [await vender_lanche(client, dono, cardapio, (forma, 2200)) for forma in ("dinheiro", "pix")]
    gratis = await vender(client, dono, 0)
    assert (await pagar(client, dono, gratis)).status_code == 201
    await fechar(client, dono)
    antes = [await ver(client, dono, f"pedidos/{numero}") for numero in (em_dinheiro, no_pix)], await ver(client, dono, "estoque/movimentos")

    sem_caixa = [await cancelar(client, dono, numero) for numero in (em_dinheiro, no_pix, gratis)]
    await abrir(client, dono, 2199)
    sem_dinheiro = await cancelar(client, dono, em_dinheiro)

    assert recusas(sem_caixa) == [(409, CAIXA_FECHADO)] * 3 and recusas([sem_dinheiro]) == [(422, SEM_DINHEIRO)]
    assert ([await ver(client, dono, f"pedidos/{numero}") for numero in (em_dinheiro, no_pix)], await ver(client, dono, "estoque/movimentos")) == antes
    assert await guardado(CashMovement) == [] and await guardado(OrderStep) == []
    # Com um centavo a mais dá, até o último.
    assert (await mover(client, dono, "suprimento", 1)).status_code == 201 and (await cancelar(client, dono, em_dinheiro)).status_code == 200
    # Uma correção depois da sangria deixa a conta da gaveta negativa. O que não é dinheiro volta do mesmo jeito.
    corrigido = await vender_lanche(client, dono, cardapio, ("dinheiro", 2200))
    assert (await mover(client, dono, "sangria", 2200)).status_code == 201
    await pagar(client, dono, corrigido, ("credito", 2200), metodo="PUT")
    assert [(await cancelar(client, dono, numero)).status_code for numero in (no_pix, gratis)] == [200, 200]
    assert (await fechar(client, dono)).json()["esperado_centavos"] == -2200


async def test_o_atendente_cancela_sozinho_o_nao_pago_e_o_pago_so_com_a_senha_do_dono(client, dono, atendente, cardapio, caplog):
    caplog.set_level("DEBUG")
    # O que não foi pago não precisa de caixa nem de senha: a que vier junto nem é conferida.
    for campos in ({}, {"senha_do_dono": ERRADA}):
        assert (await cancelar(client, atendente, await vender_lanche(client, dono, cardapio), **campos)).status_code == 200
    await abrir(client, dono)
    pedido, do_dono = [await vender_lanche(client, dono, cardapio, ("pix", 2200)) for _ in range(2)]

    sem_senha = [await cancelar(client, atendente, pedido, **campos) for campos in ({}, {"senha_do_dono": None}, {"senha_do_dono": ""}, {"email_do_dono": dono.email})]
    errada = await cancelar(client, atendente, pedido, senha_do_dono=ERRADA)
    assert recusas(sem_senha) == [(403, PRECISA_DA_SENHA)] * 4 and recusas([errada]) == [(403, SENHA_ERRADA)]
    assert (await ver(client, dono, f"pedidos/{pedido}"))["cancelamento"] is None and await guardado(CashMovement) == []

    certa, sozinho = await cancelar(client, atendente, pedido, senha_do_dono=SENHA), await cancelar(client, dono, do_dono)

    assert [(resposta.status_code, resposta.json()["cancelamento"]["cancelado_por"], resposta.json()["cancelamento"]["autorizado_por"]) for resposta in (certa, sozinho)] == [(200, "atendente Lanchonete A", "dono Lanchonete A"), (200, "dono Lanchonete A", None)]
    # A senha não volta na resposta, nem fica no banco ou no registro.
    escrito = [certa.text, errada.text, caplog.text, *[str(await guardado(tabela)) for tabela in (OrderStep, CashMovement, Order)]]
    async with app_database.async_session_maker() as session:
        escrito.append(str((await session.exec(text("SELECT * FROM entradas_recusadas"))).all()))
    assert not [trecho for trecho in escrito if SENHA in trecho or ERRADA in trecho]


async def test_a_senha_errada_no_cancelamento_e_na_entrada_entram_na_mesma_conta(client, dono, atendente, cardapio):
    async def entrar(senha: str) -> int:
        return (await client.post("/api/entrar", json={"email": dono.email, "senha": senha})).status_code

    await abrir(client, dono)
    pedido, outro = [await vender_lanche(client, dono, cardapio, ("pix", 2200)) for _ in range(2)]
    # A certa zera a conta, como na entrada.
    assert [await entrar(ERRADA) for _ in range(4)] == [401] * 4 and (await cancelar(client, atendente, outro, senha_do_dono=SENHA)).status_code == 200
    assert [await entrar(ERRADA) for _ in range(2)] == [401] * 2
    # Quem não manda a senha não gasta tentativa.
    assert [(await cancelar(client, atendente, pedido, **campos)).status_code for campos in ({"senha_do_dono": ERRADA},) * 2 + ({},) + ({"senha_do_dono": ERRADA},)] == [403] * 4

    espera = await cancelar(client, atendente, pedido, senha_do_dono=SENHA)

    assert (espera.status_code, espera.json(), 890 < int(espera.headers["retry-after"]) <= 900) == (429, {"detail": "Muitas tentativas. Tente de novo em 15 minutos."}, True)
    assert await entrar(SENHA) == 429 and (await ver(client, dono, f"pedidos/{pedido}"))["preparo"] == "na_fila"
    # O dono que já está dentro cancela sem senha.
    assert (await cancelar(client, dono, pedido)).status_code == 200


async def test_vale_a_senha_de_qualquer_dono_ativo_da_loja_e_a_de_mais_ninguem(client, dono, outra_loja, atendente, cardapio):
    await abrir(client, dono)
    pedido, outro = [await vender_lanche(client, dono, cardapio, ("pix", 2200)) for _ in range(2)]
    parado = await criar_acesso("Lanchonete A", Perfil.DONO, dono.loja_id, ativo=False)
    # Todos têm a mesma senha: quem recusa é a loja, o perfil ou o acesso desativado.
    alheias = [await cancelar(client, atendente, pedido, senha_do_dono=SENHA, email_do_dono=email) for email in (outra_loja.email, atendente.email, parado.email, "ninguem@teste.dev")]
    assert recusas(alheias) == [(403, SENHA_ERRADA)] * 4
    async with app_database.async_session_maker() as session:
        segundo = User(loja_id=dono.loja_id, nome="Segunda dona", email="segunda@teste.dev", perfil=Perfil.DONO, senha_hash=(await session.get(User, dono.usuario_id)).senha_hash)
        session.add(segundo)
        await session.commit()

    qual = await cancelar(client, atendente, pedido, senha_do_dono=SENHA)
    certa = await cancelar(client, atendente, pedido, senha_do_dono=SENHA, email_do_dono=" Segunda@TESTE.dev ")

    assert recusas([qual]) == [(403, QUAL_DONO)] and (certa.status_code, certa.json()["cancelamento"]["autorizado_por"]) == (200, "Segunda dona")
    # Com um dono só de novo, o e-mail volta a ser dispensado, mesmo que a tela o mande em branco.
    await desativar(segundo.id)
    assert (await cancelar(client, atendente, outro, senha_do_dono=SENHA, email_do_dono="  ")).json()["cancelamento"]["autorizado_por"] == "dono Lanchonete A"


async def test_enquanto_a_senha_e_conferida_o_pedido_o_caixa_e_o_estoque_continuam_livres(client, dono, atendente, cardapio, monkeypatch):
    await abrir(client, dono)
    pedido, conferindo, pode_acabar = await vender_lanche(client, dono, cardapio, ("pix", 2200)), Event(), Event()

    def conferir_devagar(*_) -> bool:
        conferindo.set()
        return pode_acabar.wait(10)

    monkeypatch.setattr("app.services.auth.verify_password", conferir_devagar)
    cancelando = asyncio.create_task(cancelar(client, atendente, pedido, senha_do_dono=SENHA))
    try:
        async with asyncio.timeout(5):
            await asyncio.to_thread(conferindo.wait)
            respostas = [await enviar(client, dono, f"pedidos/{pedido}/pronto"), await mover(client, dono, "suprimento", 100), await lancar(client, dono, "entradas", cardapio["pao"])]
    finally:
        pode_acabar.set()

    assert [resposta.status_code for resposta in respostas] == [200, 201, 201] and (await cancelando).status_code == 200


async def test_o_ja_cancelado_nao_se_cancela_nem_se_recebe_nem_se_corrige(client, dono, atendente, cardapio):
    await abrir(client, dono)
    pago, a_receber = await vender_lanche(client, dono, cardapio, ("pix", 2200)), await vender_lanche(client, dono, cardapio)
    cancelados = [(await cancelar(client, dono, numero, feito)).json() for numero, feito in ((pago, False), (a_receber, True))]
    antes = [await guardado(tabela) for tabela in (CashMovement, Payment, OrderStep)], await ver(client, dono, "estoque/movimentos")

    # Nem com outro motivo, nem com a senha errada, que assim não gasta tentativa.
    de_novo = [await cancelar(client, quem, numero, True, "Outro", senha_do_dono=ERRADA) for quem in (dono, atendente) for numero in (pago, a_receber)]
    recebidos = [await pagar(client, dono, a_receber, ("pix", 2200)), await pagar(client, dono, a_receber, ("pix", 1))]
    corrigidos = [await pagar(client, dono, numero, ("dinheiro", 2200), metodo="PUT") for numero in (pago, a_receber)]
    # O pagamento atrasado que já tinha entrado só devolve o que está registrado: o dinheiro entrou e saiu uma vez.
    repetido = await pagar(client, dono, pago, ("pix", 2200))

    assert recusas(de_novo) == [(409, JA_CANCELADO)] * 4
    assert recusas(recebidos) == [(409, "Este pedido foi cancelado, e o pagamento não foi gravado. Se o cliente já entregou o dinheiro, devolva, e registre um pedido novo se ele ainda quiser")] * 2
    assert recusas(corrigidos) == [(409, "Este pedido foi cancelado, e o pagamento dele não muda mais. O que foi recebido já voltou ao cliente na forma em que estava")] * 2
    assert (repetido.status_code, repetido.json()) == (200, cancelados[0])
    assert ([await guardado(tabela) for tabela in (CashMovement, Payment, OrderStep)], await ver(client, dono, "estoque/movimentos")) == antes
    async with app_database.async_session_maker() as session:
        assert (await session.exec(text("SELECT * FROM entradas_recusadas"))).all() == []


async def test_pedido_cancelado_nao_conta_nos_ultimos_do_cliente_nos_mais_vendidos_nem_no_que_falta_receber(client, dono, cardapio):
    cliente, refri = (await gravar(client, dono, "clientes")).json(), (await gravar(client, dono, "produtos")).json()
    lanche = await vender_lanche(client, dono, cardapio, unidades=5, cliente_id=cliente["id"])
    lata = (await gravar(client, dono, **pedir(700, (refri, 1), cliente_id=cliente["id"]))).json()
    assert await ver(client, dono, "produtos/mais-vendidos") == [cardapio["xbacon"]["id"], refri["id"]]

    assert (await cancelar(client, dono, lanche)).status_code == 200

    assert await ver(client, dono, f"clientes/{cliente['id']}/pedidos") == await ver(client, dono, "pedidos/a-receber") == [lata]
    assert await ver(client, dono, "produtos/mais-vendidos") == [refri["id"]] and [pedido["id"] for pedido in await ver(client, dono, "fila")] == [lata["id"]]
    await abrir(client, dono)
    assert (await fechar(client, dono)).json()["pedidos_a_receber"] == 1


@pytest.mark.parametrize(("acoes", "situacoes", "devolvido"), [
    (("cancelar", "cancelar"), [200, 409], 0), (("pagar", "cancelar"), [201, 403], 0), (("cancelar", "pagar"), [200, 409], 0),
    # Já pago: as duas senhas são conferidas sem trava, e só um dos dois cancela.
    (("com senha", "com senha"), [200, 409], 2200), (("corrigir", "com senha"), [200, 200], 2200), (("com senha", "corrigir"), [200, 409], 2200),
])
async def test_duas_gravacoes_ao_mesmo_tempo_no_mesmo_pedido_e_tudo_volta_uma_vez_so(client, dono, atendente, cardapio, acoes, situacoes, devolvido):
    await abrir(client, dono, 5000)
    pedido = await vender_lanche(client, dono, cardapio, *([("pix", 2200)] if devolvido else []))
    fazer = {
        "cancelar": lambda: cancelar(client, atendente, pedido), "com senha": lambda: cancelar(client, atendente, pedido, senha_do_dono=SENHA),
        "pagar": lambda: pagar(client, atendente, pedido, ("dinheiro", 2200)), "corrigir": lambda: pagar(client, atendente, pedido, ("dinheiro", 2200), metodo="PUT"),
    }

    respostas = await em_fila({"id": pedido}, *[fazer[acao]() for acao in acoes], tabela=Order)

    assert [resposta.status_code for resposta in respostas] == situacoes
    cancelado, fechado = (await ver(client, dono, f"pedidos/{pedido}"))["preparo"] == "cancelado", (await fechar(client, dono)).json()
    assert await saldos(client, dono) == ({"Pão": 10_000, "Bacon": 1000} if cancelado else {"Pão": 9000, "Bacon": 950})
    # O que saiu do caixa é o que tinha entrado, na forma que valia na hora.
    assert sum(fechado[f"devolvido_{forma}_centavos"] for forma in FORMAS) == devolvido and (not devolvido or all(fechado[f"devolvido_{forma}_centavos"] == fechado[f"{forma}_centavos"] for forma in FORMAS))


@pytest.mark.parametrize("entra", [True, False])
async def test_a_devolucao_que_chega_junto_com_o_fechamento_entra_na_conta_ou_e_recusada(client, dono, cardapio, entra):
    caixa = await abrir(client, dono, 1000)
    pedido = await vender_lanche(client, dono, cardapio, ("dinheiro", 2200))
    chamadas = [cancelar(client, dono, pedido), fechar(client, dono)]

    respostas = await em_fila(caixa, *(chamadas if entra else reversed(chamadas)), tabela=CashRegister)

    cancelado, fechado = respostas if entra else reversed(respostas)
    assert (cancelado.status_code, fechado.json()["esperado_centavos"], fechado.json()["devolvido_dinheiro_centavos"]) == ((200, 1000, 2200) if entra else (409, 3200, 0))


async def test_a_contagem_que_esperou_o_cancelamento_ja_conta_com_o_que_voltou(client, dono, cardapio):
    pedido = await vender_lanche(client, dono, cardapio)

    cancelado, contado = await em_fila(cardapio["pao"], cancelar(client, dono, pedido), lancar(client, dono, "contagens", cardapio["pao"], 4000))

    # O pão tinha voltado a 10.000: a diferença é para ele, e o saldo é o que a pessoa contou.
    assert (cancelado.status_code, contado.json()["quantidade"], (await saldos(client, dono))["Pão"]) == (200, -6000, 4000)


async def test_vender_receber_cancelar_lancar_e_fechar_ao_mesmo_tempo_nunca_ficam_presos_um_no_outro(client, dono, atendente, cardapio):
    await asyncio.gather(*[ver(client, dono, "produtos") for _ in range(16)])
    for rodada in range(5):
        caixa = await abrir(client, dono, 50_000)
        pagos, a_receber = [await vender_lanche(client, dono, cardapio, ("dinheiro", 2200)) for _ in range(2)], [await vender_lanche(client, dono, cardapio) for _ in range(2)]
        # A receita e os lançamentos pegam os mesmos produtos do cancelamento, em outra ordem.
        receita = [{"ingrediente_id": cardapio[chave]["id"], "quantidade": 50} for chave in (("bacon", "pao") if rodada % 2 else ("pao", "bacon"))]
        chamadas = [cancelar(client, atendente, pagos[0], senha_do_dono=SENHA), cancelar(client, dono, pagos[1], True), cancelar(client, atendente, a_receber[0]), pagar(client, dono, a_receber[0], ("pix", 2200)), pagar(client, dono, a_receber[1], ("dinheiro", 2200))]
        chamadas += [pagar(client, dono, pagos[1], ("pix", 2200), metodo="PUT"), mover(client, dono, "sangria", 100), gravar(client, dono, f"produtos/{cardapio['xbacon']['id']}", **cardapio["xbacon"] | {"receita": receita})]
        chamadas += [lancar(client, dono, "entradas", cardapio[chave]) for chave in ("bacon", "pao")] + [gravar(client, dono, **pedir(2200, (cardapio["xbacon"], 1))) for _ in range(3)] + [fechar(client, dono, caixa_id=caixa["id"])]
        async with asyncio.timeout(20):
            respostas = await asyncio.gather(*chamadas)
        # O banco desfaz uma das gravações quando duas ficam presas: a resposta seria um erro, e não uma destas.
        assert {resposta.status_code for resposta in respostas} <= {200, 201, 403, 409} and respostas[-1].status_code == 200


async def test_recusa_o_que_vem_fora_do_formato_e_nada_muda(client, dono, atendente, cardapio):
    pedido, certo = await vender_lanche(client, dono, cardapio), {"motivo": "x" * 200, "lanche_feito": False}
    campos = {
        "motivo": ("", "   ", "Zefa" * 51, "Zefa\x00", "Zefa\ud800", 7, None, FALTA), "lanche_feito": ("false", 0, 1, None, FALTA),
        "senha_do_dono": ("Zefa" * 33, "Zefa\x00", 7), "email_do_dono": ("Zefa" * 64, "Zefa\x00", 7), "senha": ("Zefa",), "usuario_id": (1,),
    }

    for campo, valor in [(campo, valor) for campo, valores in campos.items() for valor in valores]:
        recusa = await enviar(client, atendente, f"pedidos/{pedido}/cancelar", **certo | {campo: valor})
        assert recusa.status_code == 422 and "Zefa" not in recusa.text, (campo, valor)
    await abrir(client, dono)
    # A devolução só nasce de um cancelamento: ninguém a lança à mão.
    assert (await mover(client, dono, "devolucao", 100)).status_code == 422
    assert await guardado(OrderStep) == [] and (await enviar(client, atendente, f"pedidos/{pedido}/cancelar", **certo)).status_code == 200
