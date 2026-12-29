"""Código de barras, que não se repete na loja, e preço de custo, que só o dono vê."""
import pytest

from app.models import Category, Perfil
from tests.ajudas import FALTA, PRODUTO, como_ve, criar_acesso, em_fila, gravar, lancar, ver

CODIGO = "7890000000017"
# Um valor que não aparece em nenhum outro campo: achá-lo numa resposta é achar o custo.
CUSTO = 31_415_926
RECUSADOS = {
    "codigo_de_barras": ("123", "1" * 15, "12a4", "12 34", " 1234", "1234\n", "-1234", "１２３４", "1234\x00", "", 1234, True),
    "custo_centavos": (-1, 100_000_000, 1.5, 100.0, "100", True),
}


def ja_usado(nome: str) -> tuple[int, dict]:
    return 409, {"detail": f"Este código de barras já é do produto {nome}"}


def lido(resposta) -> tuple[int, dict]:
    return resposta.status_code, resposta.json()


async def test_os_dois_campos_sao_opcionais_e_o_dono_grava_altera_e_apaga(client, dono):
    sem_nada = await gravar(client, dono, "produtos", codigo_de_barras=FALTA, custo_centavos=FALTA)
    assert lido(sem_nada) == (201, {"id": sem_nada.json()["id"], **PRODUTO, "codigo_de_barras": None, "custo_centavos": None})

    rota = f"produtos/{sem_nada.json()['id']}"
    # Os limites de cada um. Custo zero é um custo, e não a falta dele.
    for codigo, custo in (("0000", 0), ("9" * 14, 99_999_999), (CODIGO, CUSTO), (None, None)):
        alterado = await gravar(client, dono, rota, codigo_de_barras=codigo, custo_centavos=custo)
        assert lido(alterado) == (200, {**sem_nada.json(), "codigo_de_barras": codigo, "custo_centavos": custo})
        assert await ver(client, dono, "produtos") == [alterado.json()]


@pytest.mark.parametrize(("campo", "valor"), [(campo, valor) for campo, valores in RECUSADOS.items() for valor in valores])
async def test_valor_fora_do_formato_e_recusado_ao_criar_e_ao_alterar(client, dono, campo, valor):
    gravado = (await gravar(client, dono, "produtos", codigo_de_barras=CODIGO, custo_centavos=CUSTO)).json()

    recusas = [await gravar(client, dono, rota, **{campo: valor}) for rota in ("produtos", f"produtos/{gravado['id']}")]

    assert [(resposta.status_code, resposta.json()["detail"][0]["loc"]) for resposta in recusas] == [(422, ["body", campo])] * 2
    assert await ver(client, dono, "produtos") == [gravado]


@pytest.mark.parametrize("campo", list(RECUSADOS))
async def test_alterar_sem_mandar_o_campo_e_recusado_e_nao_apaga_o_que_estava_guardado(client, dono, campo):
    gravado = (await gravar(client, dono, "produtos", codigo_de_barras=CODIGO, custo_centavos=CUSTO)).json()

    recusa = await gravar(client, dono, f"produtos/{gravado['id']}", **{"codigo_de_barras": CODIGO, "custo_centavos": CUSTO, "nome": "Outro", campo: FALTA})

    assert (recusa.status_code, [(erro["loc"], erro["type"]) for erro in recusa.json()["detail"]]) == (422, [(["body", campo], "missing")])
    assert await ver(client, dono, "produtos") == [gravado]


async def test_codigo_repetido_na_loja_e_recusado_dizendo_qual_produto_ja_usa(client, dono):
    lata = (await gravar(client, dono, "produtos", nome="Guaraná lata", codigo_de_barras="01234")).json()
    # Zeros à esquerda contam: são três códigos diferentes. E produto sem código não repete ninguém.
    agua = (await gravar(client, dono, "produtos", nome="Água", codigo_de_barras="1234")).json()
    suco = (await gravar(client, dono, "produtos", nome="Suco", codigo_de_barras="001234")).json()
    sem_codigo = [(await gravar(client, dono, "produtos", nome=nome)).json() for nome in ("X-salada", "X-tudo")]

    repetidos = [await gravar(client, dono, rota, nome="Outro", codigo_de_barras="01234") for rota in ("produtos", f"produtos/{agua['id']}", f"produtos/{sem_codigo[0]['id']}")]

    assert [lido(resposta) for resposta in repetidos] == [ja_usado("Guaraná lata")] * 3
    assert await ver(client, dono, "produtos") == [lata, suco, *sem_codigo, agua]
    # Gravar o produto com o código que ele já tem não é repetir. Inativo, ele continua dono do código; sem o código, ele o libera.
    assert (await gravar(client, dono, f"produtos/{lata['id']}", nome="Guaraná", codigo_de_barras="01234", ativo=False)).status_code == 200
    assert lido(await gravar(client, dono, "produtos", codigo_de_barras="01234")) == ja_usado("Guaraná")
    assert (await gravar(client, dono, f"produtos/{lata['id']}")).status_code == 200
    assert (await gravar(client, dono, f"produtos/{agua['id']}", codigo_de_barras="01234")).status_code == 200


@pytest.mark.parametrize("alterando", [False, True])
async def test_o_mesmo_codigo_em_dois_cadastros_ao_mesmo_tempo_fica_com_um_so(client, dono, alterando):
    bebidas = (await gravar(client, dono, "categorias")).json()
    nomes = ("Primeiro", "Segundo")
    rotas = [f"produtos/{(await gravar(client, dono, 'produtos', nome=nome)).json()['id']}" for nome in nomes] if alterando else ["produtos"] * 2

    # Com a categoria presa no banco, as duas gravações passam por toda conferência feita antes e só então disputam o código.
    disputa = [gravar(client, dono, rota, nome=nome, categoria_id=bebidas["id"], codigo_de_barras=CODIGO) for rota, nome in zip(rotas, nomes, strict=True)]
    primeiro, segundo = await em_fila(bebidas, *disputa, tabela=Category)

    assert (primeiro.status_code, lido(segundo)) == (200 if alterando else 201, ja_usado("Primeiro"))
    assert [produto["nome"] for produto in await ver(client, dono, "produtos") if produto["codigo_de_barras"] == CODIGO] == ["Primeiro"]


async def test_duas_lojas_usam_o_mesmo_codigo_e_a_recusa_nao_conta_o_produto_da_outra(client, dono, outra_loja):
    alheio = (await gravar(client, outra_loja, "produtos", nome="Segredo da B", codigo_de_barras=CODIGO, custo_centavos=CUSTO)).json()
    meu = await gravar(client, dono, "produtos", nome="Guaraná da A", codigo_de_barras=CODIGO)

    assert (meu.status_code, meu.json()["codigo_de_barras"]) == (201, CODIGO)
    assert lido(await gravar(client, dono, "produtos", codigo_de_barras=CODIGO)) == ja_usado("Guaraná da A")
    assert lido(await gravar(client, outra_loja, "produtos", codigo_de_barras=CODIGO)) == ja_usado("Segredo da B")
    # Ser dono não basta: o custo é só do dono da própria loja.
    assert (await ver(client, dono, "produtos"), await ver(client, outra_loja, "produtos")) == ([meu.json()], [alheio])


async def test_todo_perfil_ve_o_codigo_e_so_o_dono_ve_o_custo(client, dono):
    produtos = [(await gravar(client, dono, "produtos", nome=nome, codigo_de_barras=codigo, custo_centavos=custo)).json() for nome, codigo, custo in (("Arroz", CODIGO, CUSTO), ("Bala", None, None))]

    assert [(produto["codigo_de_barras"], produto["custo_centavos"]) for produto in await ver(client, dono, "produtos")] == [(CODIGO, CUSTO), (None, None)]
    for perfil in (Perfil.ATENDENTE, Perfil.COZINHA):
        vistos = await ver(client, await criar_acesso("Lanchonete A", perfil, dono.loja_id), "produtos")
        # Nem o nome do campo vem: vazio, ele já contaria que existe um custo guardado.
        assert vistos == como_ve(perfil, *produtos) and all("custo_centavos" not in produto for produto in vistos)
        assert [produto["codigo_de_barras"] for produto in vistos] == [CODIGO, None]


@pytest.mark.parametrize("perfil", [Perfil.ATENDENTE, Perfil.COZINHA])
async def test_o_custo_nao_sai_em_nenhuma_resposta_aos_outros_perfis_nem_nas_recusas_e_eles_nao_o_alteram(client, dono, perfil):
    agua = (await gravar(client, dono, "produtos", codigo_de_barras=CODIGO, custo_centavos=CUSTO)).json()
    await lancar(client, dono, "entradas", agua)
    quem = await criar_acesso("Lanchonete A", perfil, dono.loja_id)

    gravacoes = [await gravar(client, quem, rota, **campos) for rota in ("produtos", f"produtos/{agua['id']}") for campos in ({"codigo_de_barras": CODIGO, "custo_centavos": 1}, {"custo_centavos": -1}, {"custo_centavos": FALTA})]
    leituras = [await client.get(f"/api/{rota}", headers=quem.cabecalho) for rota in ("produtos", "categorias", "loja", "eu", "estoque/saldos", "estoque/movimentos", f"produtos/{agua['id']}")]
    lancamentos = [await lancar(client, quem, rota, agua, quantidade, motivo="Teste") for rota in ("entradas", "perdas", "contagens") for quantidade in (1000, -1)]

    assert [resposta.status_code for resposta in gravacoes] == [403] * 6
    for resposta in gravacoes + leituras + lancamentos:
        assert "custo" not in resposta.text and str(CUSTO) not in resposta.text, resposta.request.url
    assert [produto["custo_centavos"] for produto in await ver(client, dono, "produtos")] == [CUSTO]
