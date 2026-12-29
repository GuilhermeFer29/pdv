"""Estoque como livro de movimentos: entrada, perda e contagem escrevem linhas, e o saldo é sempre a soma delas. Quantidades em milésimos."""
import asyncio
from datetime import UTC, datetime

import pytest

from app.models import Perfil, StockMovement
from tests.ajudas import FALTA, anotar_consultas, cancelar, criar_acesso, desativar, gravar, guardado, lancar, montar_lanchonete, pedir, plantar_movimento, vender, ver

LANCAR = ("entradas", "perdas", "contagens")
# Cada perfil: o que recebe ao lançar entrada, perda e contagem e ao ver os saldos e os movimentos, e quantas linhas ficam no livro.
PERFIS = [(Perfil.DONO, [201, 201, 201, 200, 200], 3), (Perfil.ATENDENTE, [201, 201, 403, 200, 200], 2), (Perfil.COZINHA, [403] * 5, 0)]
MAIOR = 999_999_999
NUMEROS, QUANTIDADES, MOTIVOS = ("1", 1.5, True, None, FALTA), (-1, MAIOR + 1, 1.5, 1000.0, "1000", True, None, FALTA), ("x" * 201, "Venceu\x00", "Venceu\ud800", 7, None)
# O que cada rota recusa em cada campo. Só na contagem o zero vale, que é o total contado; só a perda pede motivo: vazio, só de espaços ou esquecido não serve.
RECUSADOS = {
    "entradas": {"produto_id": NUMEROS, "quantidade": (0, *QUANTIDADES), "motivo": MOTIVOS},
    "perdas": {"produto_id": NUMEROS, "quantidade": (0, *QUANTIDADES), "motivo": ("", "   ", FALTA, *MOTIVOS)},
    "contagens": {"produto_id": NUMEROS, "quantidade": QUANTIDADES, "motivo": MOTIVOS},
}


async def saldos(client, quem) -> dict[str, tuple[int, str]]:
    """Pelo nome do produto: o saldo e a situação."""
    return {linha["nome"]: (linha["saldo"], linha["situacao"]) for linha in await ver(client, quem, "estoque/saldos")}


async def livro(client, quem, filtro: str = "") -> list[tuple[str, int]]:
    """O tipo e a quantidade de cada movimento que a lista devolve, na ordem em que vêm."""
    return [(movimento["tipo"], movimento["quantidade"]) for movimento in await ver(client, quem, f"estoque/movimentos{filtro}")]


async def test_saldo_e_a_soma_do_livro_e_a_contagem_lanca_a_diferenca_mesmo_quando_e_zero(client, dono):
    refri, antes = (await gravar(client, dono, "produtos")).json(), datetime.now(UTC)
    passos = [("entradas", 24_000, {}), ("perdas", 2000, {"motivo": "  amassou "}), ("contagens", 20_000, {"motivo": "Balanço"}), ("contagens", 20_000, {})]

    lancados = [await lancar(client, dono, rota, refri, quantidade, **campos) for rota, quantidade, campos in passos]

    assert [resposta.status_code for resposta in lancados] == [201] * 4
    movimentos = await ver(client, dono, "estoque/movimentos")
    # Do mais recente para o mais antigo. A perda entra negativa, a contagem entra como a diferença, e a segunda contagem, igual ao saldo, fica registrada com zero.
    esperado = [("contagem", 0, ""), ("contagem", -2000, "Balanço"), ("perda", -2000, "amassou"), ("entrada", 24_000, "")]
    # Igualdade exata: a resposta não traz nenhum campo a mais, como a loja.
    fixos = {"produto_id": refri["id"], "registrado_por": "dono Lanchonete A", "pedido_id": None, "pedido_numero": None}
    assert movimentos == [{**fixos, "id": feito["id"], "criado_em": feito["criado_em"], "tipo": tipo, "quantidade": quantidade, "motivo": motivo} for feito, (tipo, quantidade, motivo) in zip(movimentos, esperado, strict=True)]
    assert movimentos == [resposta.json() for resposta in reversed(lancados)] and sum(movimento["quantidade"] for movimento in movimentos) == 20_000
    # A data vem no formato ISO e com fuso: sem fuso, a comparação nem roda.
    assert all(antes <= datetime.fromisoformat(movimento["criado_em"]) <= datetime.now(UTC) for movimento in movimentos)
    assert await ver(client, dono, "estoque/saldos") == [{"produto_id": refri["id"], "nome": "Refrigerante lata", "categoria_id": None, "unidade": "un", "saldo": 20_000, "estoque_minimo": 6000, "situacao": "ok"}]
    # Um movimento nunca é alterado nem apagado: não existe rota para isso, nem na lista nem em cada um.
    rotas = [(metodo, f"/api/estoque/movimentos{sufixo}") for metodo in ("PUT", "PATCH", "DELETE") for sufixo in ("", f"/{movimentos[0]['id']}")]
    tentativas = [await client.request(metodo, rota, json={"quantidade": 1}, headers=dono.cabecalho) for metodo, rota in rotas]
    assert all(resposta.status_code in (404, 405) for resposta in tentativas) and await ver(client, dono, "estoque/movimentos") == movimentos


@pytest.mark.parametrize(("perfil", "esperadas", "linhas"), PERFIS)
async def test_dono_lanca_e_conta_atendente_lanca_mas_nao_conta_e_cozinha_nao_ve_nem_lanca(client, dono, perfil, esperadas, linhas):
    refri = (await gravar(client, dono, "produtos")).json()
    quem = dono if perfil is Perfil.DONO else await criar_acesso("Lanchonete A", perfil, dono.loja_id)

    # Quem lançou é quem está na sessão: o usuário e a loja enviados no pedido não valem.
    respostas = [await lancar(client, quem, rota, refri, 5000, motivo="Venceu", usuario_id=dono.usuario_id + 99, loja_id=dono.loja_id + 99) for rota in LANCAR]
    respostas += [await client.get(f"/api/estoque/{rota}", headers=quem.cabecalho) for rota in ("saldos", "movimentos")]

    assert [resposta.status_code for resposta in respostas] == esperadas
    feitos = [(movimento["tipo"], movimento["quantidade"], movimento["registrado_por"]) for movimento in await ver(client, dono, "estoque/movimentos")]
    assert [linha["usuario_id"] for linha in await guardado(StockMovement)] == [quem.usuario_id] * linhas
    assert feitos == [(tipo, quantidade, f"{perfil.value} Lanchonete A") for tipo, quantidade in (("contagem", 5000), ("perda", -5000), ("entrada", 5000))][3 - linhas:]


@pytest.mark.parametrize("rota", [f"POST /api/estoque/{rota}" for rota in LANCAR] + ["GET /api/estoque/saldos", "GET /api/estoque/movimentos"])
async def test_sem_sessao_ou_com_acesso_desativado_nenhuma_rota_do_estoque_abre(client, dono, rota):
    desativado = await criar_acesso("Lanchonete A", Perfil.DONO, dono.loja_id, ativo=False)

    assert [(await client.request(*rota.split(), headers=cabecalho)).status_code for cabecalho in ({}, desativado.cabecalho)] == [401, 401]


@pytest.mark.parametrize(("rota", "campo", "valor"), [(rota, campo, valor) for rota, campos in RECUSADOS.items() for campo, valores in campos.items() for valor in valores])
async def test_recusa_lancamento_fora_do_formato_ou_sem_campo_obrigatorio_e_nada_entra_no_livro(client, dono, rota, campo, valor):
    refri = (await gravar(client, dono, "produtos")).json()

    recusa = await lancar(client, dono, rota, refri, **{"motivo": "Venceu", campo: valor})

    assert (recusa.status_code, await livro(client, dono), await saldos(client, dono)) == (422, [], {"Refrigerante lata": (0, "sem_contagem")})


@pytest.mark.parametrize(("minimo", "contado", "situacao"), [(6000, 6001, "ok"), (6000, 6000, "acabando"), (6000, 1, "acabando"), (6000, 0, "esgotado"), (0, 1, "ok"), (0, 0, "esgotado")])
async def test_situacao_e_acabando_do_minimo_para_baixo_e_esgotado_do_zero_para_baixo(client, dono, minimo, contado, situacao):
    refri = (await gravar(client, dono, "produtos", estoque_minimo=minimo)).json()

    contagem = await lancar(client, dono, "contagens", refri, contado)

    assert (contagem.status_code, await saldos(client, dono)) == (201, {"Refrigerante lata": (contado, situacao)})


async def test_quantidades_nos_limites_somam_sem_estourar_e_os_saldos_fazem_as_mesmas_consultas_sem_produto_ou_com_varios(client, dono, engine):
    comandos = anotar_consultas(engine)
    assert await ver(client, dono, "estoque/saldos") == [] and len(comandos) == 3
    cheio, vazio, parado = [(await gravar(client, dono, "produtos", nome=nome, estoque_minimo=MAIOR)).json() for nome in ("Cheio", "Vazio", "Parado")]

    lancados = [await lancar(client, dono, "entradas", cheio, quantidade, motivo=f"  {'x' * 200} ") for quantidade in (MAIOR, MAIOR, MAIOR, 1)]
    lancados += [await lancar(client, dono, "perdas", vazio, MAIOR, motivo="x") for _ in range(3)]

    assert [resposta.status_code for resposta in lancados] == [201] * 7 and lancados[0].json()["motivo"] == "x" * 200
    comandos.clear()
    # Três vezes o maior lançamento não cabe em 32 bits, e a soma não estoura. A perda maior que o saldo é aceita: o saldo fica negativo até a contagem acertar. Três consultas, como sem produto.
    assert await saldos(client, dono) == {"Cheio": (3 * MAIOR + 1, "ok"), "Vazio": (-3 * MAIOR, "esgotado"), "Parado": (0, "sem_contagem")} and len(comandos) == 3
    contagens = [await lancar(client, dono, "contagens", produto, contado) for produto, contado in ((cheio, 0), (vazio, MAIOR))]
    assert [resposta.json()["quantidade"] for resposta in contagens] == [-3 * MAIOR - 1, 4 * MAIOR]
    assert await saldos(client, dono) == {"Cheio": (0, "esgotado"), "Vazio": (MAIOR, "acabando"), "Parado": (0, "sem_contagem")}


async def test_composto_nao_tem_prateleira_lancar_nele_e_recusado_e_os_saldos_sao_dos_ingredientes(client, dono):
    itens = await montar_lanchonete(client, dono)
    for chave, quantidade in (("pao", 10_000), ("bacon", 1500)):
        await lancar(client, dono, "entradas", itens[chave], quantidade)

    recusas = [await lancar(client, dono, rota, itens["xbacon"], motivo="Caiu") for rota in LANCAR]

    assert [(resposta.status_code, resposta.json()) for resposta in recusas] == [(422, {"detail": "Produto composto não tem estoque próprio: lance nos ingredientes"})] * 3
    # Um por produto com prateleira, pelo nome e cada um na sua unidade: o x-bacon não aparece, nem com saldo zero.
    linhas = [(linha["nome"], linha["unidade"], linha["saldo"], linha["situacao"]) for linha in await ver(client, dono, "estoque/saldos")]
    assert linhas == [("Bacon", "kg", 1500, "acabando"), ("Hambúrguer", "un", 0, "sem_contagem"), ("Pão", "un", 10_000, "ok")]
    assert await livro(client, dono) == [("entrada", 1500), ("entrada", 10_000)] and await livro(client, dono, f"?produto_id={itens['xbacon']['id']}") == []


async def test_produto_inativo_sai_dos_saldos_o_livro_dele_continua_e_ele_volta_com_a_soma_inteira(client, dono):
    refri = (await gravar(client, dono, "produtos")).json()
    await lancar(client, dono, "entradas", refri, 9000)
    await gravar(client, dono, f"produtos/{refri['id']}", ativo=False)

    # O que sobrou do produto que saiu de cena ainda pode ser lançado: o livro registra o que aconteceu.
    perda = await lancar(client, dono, "perdas", refri, 2000, motivo="Venceu")

    assert (perda.status_code, await saldos(client, dono), await livro(client, dono, f"?produto_id={refri['id']}")) == (201, {}, [("perda", -2000), ("entrada", 9000)])
    await gravar(client, dono, f"produtos/{refri['id']}")
    assert await saldos(client, dono) == {"Refrigerante lata": (7000, "ok")}


async def test_produto_de_outra_loja_nao_existe_para_o_estoque_e_uma_loja_nao_ve_o_livro_da_outra(client, dono, outra_loja):
    refri, alheio = [(await gravar(client, quem, "produtos")).json() for quem in (dono, outra_loja)]
    for quem, produto, quantidade in ((dono, refri, 5000), (outra_loja, alheio, 9000)):
        await lancar(client, quem, "entradas", produto, quantidade)

    # O produto de outra loja recebe a mesma resposta do que não existe, ou de um número que nem cabe no banco: ao lançar e ao filtrar a lista.
    for numero in (refri["id"], 999_999, 0, -1, 2**31, 10**30):
        tentativas = [await lancar(client, outra_loja, rota, {"id": numero}, motivo="Tomado") for rota in LANCAR]
        tentativas.append(await client.get(f"/api/estoque/movimentos?produto_id={numero}", headers=outra_loja.cabecalho))
        assert [(resposta.status_code, resposta.json()) for resposta in tentativas] == [(404, {"detail": "Produto não encontrado"})] * 4, numero
    assert (await client.get("/api/estoque/movimentos?produto_id=refri", headers=dono.cabecalho)).status_code == 422
    # Mesmo nome de produto nas duas lojas: cada uma vê e soma só o seu livro.
    assert (await saldos(client, dono), await saldos(client, outra_loja)) == ({"Refrigerante lata": (5000, "acabando")}, {"Refrigerante lata": (9000, "ok")})
    assert [await livro(client, quem) for quem in (dono, outra_loja)] == [[("entrada", 5000)], [("entrada", 9000)]]


async def test_saldo_soma_todo_tipo_de_movimento_da_loja_e_nenhuma_linha_de_outra_loja(client, dono, outra_loja):
    refri = (await gravar(client, dono, "produtos")).json()
    await lancar(client, dono, "entradas", refri, 10_000)
    # Linhas que as rotas do estoque não escrevem: a venda e o cancelamento são do pedido, e a de outra loja com este produto só existiria por defeito.
    for quem, tipo, quantidade in ((dono, "venda", -3000), (dono, "cancelamento", 1000), (outra_loja, "entrada", 70_000)):
        await plantar_movimento(quem, refri, tipo, quantidade)

    assert (await saldos(client, dono), await livro(client, dono)) == ({"Refrigerante lata": (8000, "ok")}, [("cancelamento", 1000), ("venda", -3000), ("entrada", 10_000)])
    # A contagem também calcula a diferença só com o livro da loja.
    assert (await lancar(client, dono, "contagens", refri, 8000)).json()["quantidade"] == 0


async def test_duas_contagens_do_mesmo_produto_ao_mesmo_tempo_deixam_o_saldo_que_uma_delas_contou(client, dono):
    refri = (await gravar(client, dono, "produtos")).json()
    await lancar(client, dono, "entradas", refri, 10_000)
    # Uma conexão com o banco já aberta para cada contagem, como faz `ao_mesmo_tempo`: sem isso, a segunda ainda estaria abrindo a sua quando a primeira acabasse.
    await asyncio.gather(*[ver(client, dono, "produtos") for _ in range(2)])

    contagens = await asyncio.gather(*[lancar(client, dono, "contagens", refri, contado) for contado in (8000, 7000)])

    assert [resposta.status_code for resposta in contagens] == [201, 201]
    # A segunda espera a primeira e lança a diferença para o saldo que ela deixou. Sem a espera, as duas tirariam a diferença do mesmo saldo de 10.000 e o livro somaria 5.000, que ninguém contou.
    assert sorted(resposta.json()["quantidade"] for resposta in contagens) in ([-2000, -1000], [-3000, 1000])
    assert await saldos(client, dono) in ({"Refrigerante lata": (8000, "ok")}, {"Refrigerante lata": (7000, "ok")})


async def test_lista_traz_os_cem_movimentos_mais_recentes_e_filtra_por_produto(client, dono):
    agua, refri = [(await gravar(client, dono, "produtos", nome=nome)).json() for nome in ("Água", "Refrigerante")]
    await lancar(client, dono, "entradas", agua, 500)
    for quantidade in range(1, 102):
        await lancar(client, dono, "entradas", refri, quantidade)

    todos, da_agua, do_refri = [await livro(client, dono, filtro) for filtro in ("", f"?produto_id={agua['id']}", f"?produto_id={refri['id']}")]

    # Do mais recente para o mais antigo: com 102 no livro, a entrada da água e a primeira do refrigerante ficam de fora.
    assert todos == do_refri == [("entrada", quantidade) for quantidade in range(101, 1, -1)] and da_agua == [("entrada", 500)]
    # O saldo soma o livro inteiro, não só o que a lista mostra.
    assert await saldos(client, dono) == {"Refrigerante": (5151, "acabando"), "Água": (500, "acabando")}


async def test_o_movimento_que_um_pedido_escreveu_diz_o_numero_do_dia_dele_com_as_mesmas_consultas_para_um_ou_varios(client, dono, outra_loja, engine):
    # O pedido da outra loja afasta o número do dia do número de registro.
    await vender(client, outra_loja, 700)
    refri = (await gravar(client, dono, "produtos")).json()
    await lancar(client, dono, "entradas", refri, 9000)
    comandos, consultas = anotar_consultas(engine), set()
    for _ in range(2):
        feito = (await gravar(client, dono, **pedir(700, (refri, 1)))).json()
        comandos.clear()
        await ver(client, dono, "estoque/movimentos")
        consultas.add(len(comandos))
    await cancelar(client, dono, feito["id"], True)

    linhas = [(linha["tipo"], linha["pedido_id"], linha["pedido_numero"]) for linha in await ver(client, dono, f"estoque/movimentos?produto_id={refri['id']}")]
    assert linhas == [("perda", 3, 2), ("cancelamento", 3, 2), ("venda", 3, 2), ("venda", 2, 1), ("entrada", None, None)] and len(consultas) == 1


async def test_cada_movimento_traz_o_nome_de_quem_lancou_mesmo_desativado_com_as_mesmas_consultas_para_um_ou_varios(client, dono, engine):
    refri, atendente = (await gravar(client, dono, "produtos")).json(), await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id)
    comandos, consultas = anotar_consultas(engine), set()
    for quem in (atendente, dono, atendente, dono):
        # Quem lança recebe o seu nome, e não o de outra pessoa da loja.
        assert (await lancar(client, quem, "entradas", refri)).json()["registrado_por"] == quem.nome
        comandos.clear()
        await ver(client, dono, f"estoque/movimentos?produto_id={refri['id']}")
        consultas.add(len(comandos))
    await desativar(atendente.usuario_id)

    assert [movimento["registrado_por"] for movimento in await ver(client, dono, "estoque/movimentos")] == [dono.nome, atendente.nome] * 2 and len(consultas) == 1
