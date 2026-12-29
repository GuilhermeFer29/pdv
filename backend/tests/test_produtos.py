"""Categorias e produtos vendidos por unidade. Os testes de outra loja falham se `da_loja` perder o filtro por loja."""
import asyncio

import pytest

from app.models import Perfil
from tests.ajudas import CATEGORIA, FALTA, PRODUTO, como_ve, criar_acesso, gravar, ver

# Só a categoria, o código de barras, o custo e os campos fiscais podem faltar (`FALTA`) ao criar um produto: o resto não vira zero quando é esquecido.
RECUSADOS = {
    "categorias": {"nome": ("", "   ", "x" * 61, "Chá\x00", 7, None, FALTA), "ordem": (-1, 10_000, 1.5, "1", True, None, FALTA)},
    "produtos": {
        "nome": ("", "   ", "x" * 121, "Pão\x00", 7, None, FALTA), "categoria_id": ("1", 1.5, True), "preco_centavos": (-1, 100_000_000, 7.5, 700.0, "700", True, None, FALTA),
        "unidade": ("caixa", "KG", "", None, FALTA), "estoque_minimo": (-1, 1_000_000_000, 0.5, "6000", True, None, FALTA), "vendavel": ("sim", 1, None, FALTA),
        "ativo": ("sim", 1, None, FALTA), "remocoes": (["sem cebola"] * 21, ["  "], ["x" * 41], ["sem\x00"], ["sem\ud800"], [7], "sem cebola", None, FALTA),
        "ncm": ("1234567", "123456789", "1234567a", "１２３４５６７８", " 12345678", 12345678, ""), "cest": ("123456", "12345678"),
        "origem": ("9", "10", "-1", 0), "csosn": ("12", "12345", "1o2"), "cclasstrib": ("12345", "1234567"),
        "tipo": ("caixa", "COMPOSTO", "", 7, None, FALTA), "receita": ("pão", [7], {}, None, FALTA), "adicionais": ("extra", [7], {}, None, FALTA),
    },
}


# Como no dicionário. Pelo código das letras, o "Z" viria antes do "a", e o "Á", depois de todas.
NO_DICIONARIO = ["açaí", "acarajé", "Agua a", "Água b", "agua c", "Batata a", "batata b", "Éclair", "edamame", "Óleo", "ovo", "Zebra"]


@pytest.mark.parametrize("rota", ["categorias", "produtos", "estoque/saldos"])
async def test_as_listas_vem_como_no_dicionario_sem_diferenciar_maiuscula_nem_acento(client, dono, rota):
    for nome in reversed(NO_DICIONARIO):
        assert (await gravar(client, dono, "categorias" if rota == "categorias" else "produtos", nome=nome)).status_code == 201

    assert [linha["nome"] for linha in await ver(client, dono, rota)] == NO_DICIONARIO


@pytest.mark.parametrize("perfil", list(Perfil))
async def test_qualquer_perfil_ve_as_categorias_e_os_produtos_da_loja(client, dono, perfil):
    bebidas = (await gravar(client, dono, "categorias")).json()
    refri = (await gravar(client, dono, "produtos", categoria_id=bebidas["id"])).json()
    amendoim = (await gravar(client, dono, "produtos", nome="Amendoim", vendavel=False)).json()
    quem = dono if perfil is Perfil.DONO else await criar_acesso("Lanchonete A", perfil, dono.loja_id)

    # Igualdade exata: a resposta não traz nenhum campo a mais, como a loja. Os produtos vêm pelo nome, com os que não são vendáveis.
    assert await ver(client, quem, "categorias") == [{"id": bebidas["id"], **CATEGORIA}]
    assert await ver(client, quem, "produtos") == como_ve(perfil, {**amendoim, "vendavel": False}, {"id": refri["id"], **PRODUTO, "categoria_id": bebidas["id"]})


async def test_dono_cadastra_e_altera_categoria_e_a_lista_segue_a_ordem_e_depois_o_nome(client, dono):
    limites = [("  Lanches ", 9999), ("Porções", 0), ("B", 0), ("x" * 60, 5)]
    criadas = [await gravar(client, dono, "categorias", nome=nome, ordem=ordem) for nome, ordem in limites]
    lanches = criadas[0].json()

    assert [resposta.status_code for resposta in criadas] == [201] * 4 and lanches == {"id": lanches["id"], "nome": "Lanches", "ordem": 9999, "controla_estoque": True}
    assert [categoria["nome"] for categoria in await ver(client, dono, "categorias")] == ["B", "Porções", "x" * 60, "Lanches"]
    alterada = await gravar(client, dono, f"categorias/{lanches['id']}", nome="Sanduíches", ordem=0)
    assert (alterada.status_code, alterada.json()) == (200, {"id": lanches["id"], "nome": "Sanduíches", "ordem": 0, "controla_estoque": True})
    assert [categoria["nome"] for categoria in await ver(client, dono, "categorias")] == ["B", "Porções", "Sanduíches", "x" * 60]


async def test_nome_de_categoria_nao_se_repete_na_loja_nem_com_outras_letras_mas_outra_loja_pode_usar(client, dono, outra_loja):
    bebidas, lanches = [(await gravar(client, dono, "categorias", nome=nome)).json() for nome in ("Bebidas", "Lanches")]

    repetidas = [await gravar(client, dono, "categorias", ordem=7), await gravar(client, dono, "categorias", nome=" BEBIDAS ")]
    repetidas += [await gravar(client, dono, f"categorias/{lanches['id']}", nome="bebidas")]

    assert [(resposta.status_code, resposta.json()) for resposta in repetidas] == [(409, {"detail": "Já existe uma categoria com esse nome"})] * 3
    # Gravar a categoria com o nome que ela já tem não é repetir.
    mesma = await gravar(client, dono, f"categorias/{bebidas['id']}", ordem=3)
    assert (mesma.status_code, mesma.json()) == (200, {**bebidas, "ordem": 3})
    assert (await gravar(client, outra_loja, "categorias")).status_code == 201
    assert await ver(client, dono, "categorias") == [lanches, mesma.json()]


async def test_duas_categorias_com_o_mesmo_nome_ao_mesmo_tempo_criam_uma_so(client, dono):
    respostas = await asyncio.gather(gravar(client, dono, "categorias"), gravar(client, dono, "categorias"))

    assert sorted(resposta.status_code for resposta in respostas) == [201, 409]
    assert len(await ver(client, dono, "categorias")) == 1


@pytest.mark.parametrize(("rota", "campo", "valor"), [(rota, campo, valor) for rota, campos in RECUSADOS.items() for campo, valores in campos.items() for valor in valores])
async def test_recusa_cadastro_fora_do_formato_ou_sem_campo_obrigatorio_ao_criar_e_ao_alterar(client, dono, rota, campo, valor):
    gravado = (await gravar(client, dono, rota)).json()

    recusas = [await gravar(client, dono, destino, **{campo: valor}) for destino in (rota, f"{rota}/{gravado['id']}")]

    assert [resposta.status_code for resposta in recusas] == [422, 422]
    assert await ver(client, dono, rota) == [gravado]


@pytest.mark.parametrize("unidade", ["un", "kg", "g", "l", "ml"])
async def test_produto_so_com_os_campos_obrigatorios_fica_sem_categoria_e_sem_dados_fiscais(client, dono, unidade):
    minimo = {"nome": "P", "preco_centavos": 0, "unidade": unidade, "estoque_minimo": 0, "vendavel": True, "ativo": True, "remocoes": []}
    # O tipo, a receita e os adicionais também vêm sempre.
    minimo |= {"tipo": "unidade", "receita": [], "adicionais": []}

    criado = await client.post("/api/produtos", json=minimo, headers=dono.cabecalho)

    assert (criado.status_code, criado.json()) == (201, {"id": criado.json()["id"], **PRODUTO, **minimo})


async def test_dono_cadastra_produto_com_todos_os_campos_nos_limites_e_depois_troca_tudo(client, dono):
    bebidas = (await gravar(client, dono, "categorias")).json()
    fiscais = {"ncm": "22021000", "cest": "0300700", "origem": "8", "csosn": "0102", "cclasstrib": "000001", "codigo_de_barras": "00012345678905", "custo_centavos": 99_999_999}
    cheio = {"nome": "x" * 120, "categoria_id": bebidas["id"], "preco_centavos": 99_999_999, "unidade": "ml", "estoque_minimo": 999_999_999}
    cheio |= {"vendavel": False, "ativo": False, "remocoes": ["x" * 40] + [f"sem item {numero}" for numero in range(19)], **fiscais}
    cheio |= {"tipo": "unidade", "receita": [], "adicionais": [], "controla_estoque": True, "disponivel": None, "situacao": "ok"}

    criado = await gravar(client, dono, "produtos", **cheio | {"nome": f" {cheio['nome']}  ", "remocoes": [f"  {texto} " for texto in cheio["remocoes"]]})

    produto_id = criado.json()["id"]
    assert (criado.status_code, criado.json()) == (201, {"id": produto_id, **cheio})
    for origem, csosn in (("0", "500"), ("8", "0102")):
        assert (await gravar(client, dono, f"produtos/{produto_id}", **cheio | {"origem": origem, "csosn": csosn})).status_code == 200
    trocado = await gravar(client, dono, f"produtos/{produto_id}")
    assert (trocado.status_code, trocado.json()) == (200, {"id": produto_id, **PRODUTO})
    assert await ver(client, dono, "produtos") == [trocado.json()]


async def test_produto_nao_e_apagado_sai_de_cena_ficando_inativo_e_pode_voltar(client, dono):
    bebidas, refri = (await gravar(client, dono, "categorias")).json(), (await gravar(client, dono, "produtos")).json()

    inativos = [await gravar(client, dono, f"produtos/{refri['id']}", ativo=False) for _ in range(2)]

    # A segunda chamada não muda nada e recebe a mesma resposta.
    assert [(resposta.status_code, resposta.json()) for resposta in inativos] == [(200, {**refri, "ativo": False})] * 2
    assert await ver(client, dono, "produtos") == [{**refri, "ativo": False}]
    apagar = [await client.delete(f"/api/{rota}", headers=dono.cabecalho) for rota in (f"produtos/{refri['id']}", f"categorias/{bebidas['id']}")]
    assert [resposta.status_code for resposta in apagar] == [405, 405]
    assert (await gravar(client, dono, f"produtos/{refri['id']}")).json() == refri and await ver(client, dono, "categorias") == [bebidas]


@pytest.mark.parametrize("perfil", [Perfil.ATENDENTE, Perfil.COZINHA])
async def test_atendente_e_cozinha_nao_cadastram_nem_alteram_categoria_ou_produto(client, dono, perfil):
    bebidas, refri = (await gravar(client, dono, "categorias")).json(), (await gravar(client, dono, "produtos")).json()
    quem = await criar_acesso("Lanchonete A", perfil, dono.loja_id)

    rotas = ("categorias", f"categorias/{bebidas['id']}", "produtos", f"produtos/{refri['id']}")
    recusas = [await gravar(client, quem, rota, nome="Tomado") for rota in rotas]

    assert [resposta.status_code for resposta in recusas] == [403] * 4
    assert (await ver(client, quem, "categorias"), await ver(client, quem, "produtos")) == ([bebidas], como_ve(perfil, refri))


@pytest.mark.parametrize("rota", [f"{metodo} /api/{nome}" for nome in ("categorias", "produtos") for metodo in ("GET", "POST")] + ["PUT /api/categorias/1", "PUT /api/produtos/1"])
async def test_sem_sessao_ou_com_acesso_desativado_nenhuma_rota_do_cadastro_abre(client, dono, rota):
    desativado = await criar_acesso("Lanchonete A", Perfil.DONO, dono.loja_id, ativo=False)

    assert (await client.request(*rota.split())).status_code == 401
    assert (await client.request(*rota.split(), headers=desativado.cabecalho)).status_code == 401


async def test_uma_loja_nao_lista_nao_altera_nem_usa_categoria_ou_produto_da_outra(client, dono, outra_loja):
    bebidas = (await gravar(client, dono, "categorias")).json()
    # A loja enviada no pedido não vale: o produto fica na loja de quem cadastra.
    refri = (await gravar(client, dono, "produtos", categoria_id=bebidas["id"], loja_id=outra_loja.loja_id)).json()
    arroz = (await gravar(client, outra_loja, "produtos", nome="Arroz")).json()
    alheios = {"categorias": (bebidas["id"], "Categoria não encontrada"), "produtos": (refri["id"], "Produto não encontrado")}

    assert (await ver(client, outra_loja, "categorias"), await ver(client, outra_loja, "produtos")) == ([], [arroz])
    # O que é de outra loja recebe a mesma resposta do que não existe, ou de um número que nem cabe no banco.
    for rota, (alheio, nao_achou) in alheios.items():
        for numero in (alheio, 999_999, 0, 2**31, 10**30):
            resposta = await gravar(client, outra_loja, f"{rota}/{numero}", nome="Tomado")
            assert (resposta.status_code, resposta.json()) == (404, {"detail": nao_achou}), (rota, numero)
    # A categoria de outra loja também não entra num produto, nem ao criar nem ao alterar.
    for numero in (bebidas["id"], 999_999, 0, -1, 2**31, 10**30):
        for rota in ("produtos", f"produtos/{arroz['id']}"):
            resposta = await gravar(client, outra_loja, rota, categoria_id=numero)
            assert (resposta.status_code, resposta.json()) == (404, {"detail": "Categoria não encontrada"}), (rota, numero)
    assert (await ver(client, dono, "categorias"), await ver(client, dono, "produtos")) == ([bebidas], [refri])
    assert await ver(client, outra_loja, "produtos") == [arroz]
