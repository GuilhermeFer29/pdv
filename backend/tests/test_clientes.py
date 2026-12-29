"""Clientes com endereços. Os testes de outra loja falham se `da_loja` perder o filtro por loja."""
import pytest

from app.models import Perfil
from tests.ajudas import CLIENTE, ENDERECO, FALTA, anotar_consultas, ao_mesmo_tempo, criar_acesso, gravar, ver

REPETIDO = (409, {"detail": "Já existe um cliente com esse telefone"})
# Como o telefone é digitado e como fica guardado: só DDD e número.
TELEFONES = {
    "(43) 90000-0000": "43900000000", "+55 43 90000-0000": "43900000000", "5543900000000": "43900000000", " 43/3333.4444 ": "4333334444", "+55 (43) 3333-4444": "4333334444",
    # 55 também é um DDD: só sai da frente quando sobra um telefone inteiro.
    "(55) 99999-0000": "55999990000", "55 3333-4444": "5533334444", "+55 55 99999-0000": "55999990000",
    # Copiado do WhatsApp, vem com marcas invisíveis, espaço fixo e outro traço.
    "\u202a+55\u00a043\u00a090000\u20110000\u202c": "43900000000",
}
RECUSADOS = {
    "nome": ("", "   ", "x" * 121, "Ana\x00", "Ana\ud800", 7, None, FALTA),
    "telefone": (
        "", "()-", "90000-0000", "439000000", "443900000000", "555439000000001", "(03) 3333-4444", "043 3333-4444", "43 90000-0000 ramal", "43%90000_0000",
        "４３９０００００００", "43900000000\x00", 43900000000, None, FALTA,
        # Com um algarismo a menos, sem DDD ou de outro país: nenhum pode virar um telefone de outro DDD.
        "+55 43 9000-000", "55 43 9000-000", "+55 4333-4444", "+1 415 555 2671", "+43 90000-0000", "43 90000-000", "+55 43 90000-000", "55 90000-000", "+55 43 9999-8888",
    ),
    "observacao": ("x" * 301, "Oi\x00", 7, None),
    # O PUT troca os endereços inteiros: esquecer a lista não pode apagar todos.
    "enderecos": ([ENDERECO] * 6, [7], {}, "Rua das Flores", None, FALTA),
}
ENDERECOS_RECUSADOS = {
    "logradouro": ("", "  ", "x" * 121, "Rua\x00", 7, None, FALTA), "numero": ("", "  ", "x" * 11, "1\x00", 120, None, FALTA), "bairro": ("", "  ", "x" * 61, "B\x00", 7, None, FALTA),
    "complemento": ("x" * 61, "C\x00", 7, None), "referencia": ("x" * 121, "R\x00", 7, None),
}
ERRADOS = [{campo: valor} for campo, valores in RECUSADOS.items() for valor in valores]
TROCADOS = [ENDERECO | {campo: valor} for campo, valores in ENDERECOS_RECUSADOS.items() for valor in valores]
ERRADOS += [{"enderecos": [ENDERECO, {campo: valor for campo, valor in trocado.items() if valor is not FALTA}]} for trocado in TROCADOS]


async def buscar(client, quem, busca: str) -> list[dict]:
    resposta = await client.get("/api/clientes", params={"busca": busca}, headers=quem.cabecalho)
    assert resposta.status_code == 200
    return resposta.json()


@pytest.mark.parametrize("perfil", [Perfil.DONO, Perfil.ATENDENTE])
async def test_dono_e_atendente_cadastram_alteram_e_acham_cliente(client, dono, perfil):
    quem = dono if perfil is Perfil.DONO else await criar_acesso("Lanchonete A", perfil, dono.loja_id)

    criado = await gravar(client, quem, "clientes", telefone="+55 (43) 90000-1234")
    # Igualdade exata: a resposta não traz nenhum campo a mais, como a loja.
    assert (criado.status_code, criado.json()) == (201, {"id": criado.json()["id"], **CLIENTE})
    alterado = await gravar(client, quem, f"clientes/{criado.json()['id']}", nome="Zé", observacao="Sem cebola")
    assert (alterado.status_code, alterado.json()) == (200, {**criado.json(), "nome": "Zé", "observacao": "Sem cebola"})
    assert await ver(client, quem, "clientes") == await buscar(client, quem, "zé") == [alterado.json()]


async def test_cozinha_e_quem_nao_entrou_nao_veem_nem_gravam_clientes(client, dono):
    jose = (await gravar(client, dono, "clientes")).json()
    cozinha = await criar_acesso("Lanchonete A", Perfil.COZINHA, dono.loja_id)

    for cabecalho, recusa in ((cozinha.cabecalho, 403), ({}, 401)):
        for metodo, rota in (("GET", "clientes"), ("GET", "clientes?busca=jose"), ("POST", "clientes"), ("PUT", f"clientes/{jose['id']}")):
            resposta = await client.request(metodo, f"/api/{rota}", json=CLIENTE | {"telefone": "4333334444"}, headers=cabecalho)
            assert resposta.status_code == recusa and "José" not in resposta.text, (metodo, rota)
    assert await ver(client, dono, "clientes") == [jose]


@pytest.mark.parametrize(("digitado", "guardado"), TELEFONES.items())
async def test_telefone_digitado_de_qualquer_jeito_fica_so_com_ddd_e_numero_e_e_achado_do_mesmo_jeito(client, dono, digitado, guardado):
    criado = await gravar(client, dono, "clientes", telefone=digitado)

    assert (criado.status_code, criado.json()["telefone"]) == (201, guardado)
    assert await buscar(client, dono, digitado) == await buscar(client, dono, guardado) == [criado.json()]


@pytest.mark.parametrize("errado", ERRADOS)
async def test_recusa_cliente_fora_do_formato_ao_criar_e_ao_alterar_sem_repetir_o_que_foi_enviado(client, dono, errado):
    jose = (await gravar(client, dono, "clientes")).json()

    recusas = [await gravar(client, dono, rota, **{"telefone": "4333334444"} | errado) for rota in ("clientes", f"clientes/{jose['id']}")]

    assert [resposta.status_code for resposta in recusas] == [422, 422]
    assert not any(dado in resposta.text for resposta in recusas for dado in ("90000", "Flores", "José", "xxx"))
    assert await ver(client, dono, "clientes") == [jose]


async def test_cliente_vai_de_nenhum_a_cinco_enderecos_nos_limites_e_o_que_e_opcional_pode_faltar(client, dono):
    maior = {"logradouro": "x" * 120, "numero": "x" * 10, "bairro": "x" * 60, "complemento": "x" * 60, "referencia": "x" * 120}
    cheio = {"nome": "x" * 120, "observacao": "x" * 300, "enderecos": [maior, *[ENDERECO | {"numero": numero} for numero in ("s/n", "9", "120-A", "1")]]}
    folgado = cheio | {"nome": f"  {cheio['nome']} ", "observacao": f" {cheio['observacao']} ", "enderecos": [{campo: f" {texto}  " for campo, texto in casa.items()} for casa in cheio["enderecos"]]}
    minimo = {"observacao": FALTA, "enderecos": [{campo: ENDERECO[campo] for campo in ("logradouro", "numero", "bairro")}]}

    criados = [await gravar(client, dono, "clientes", **folgado), await gravar(client, dono, "clientes", telefone="4333330001", **minimo), await gravar(client, dono, "clientes", telefone="4333330002", enderecos=[])]

    assert [resposta.status_code for resposta in criados] == [201] * 3
    # Os endereços voltam na ordem enviada, e o opcional que faltou volta vazio.
    esperados = [CLIENTE | cheio, CLIENTE | {"telefone": "4333330001"}, CLIENTE | {"telefone": "4333330002", "enderecos": []}]
    assert [resposta.json() for resposta in criados] == [{"id": resposta.json()["id"], **esperado} for resposta, esperado in zip(criados, esperados)]
    assert await ver(client, dono, "clientes") == [resposta.json() for resposta in reversed(criados)]


async def test_telefone_nao_se_repete_na_loja_mas_outra_loja_pode_ter_o_mesmo(client, dono, outra_loja):
    jose, ana = [(await gravar(client, dono, "clientes", **campos)).json() for campos in ({}, {"nome": "Ana", "telefone": "4333334444"})]

    repetidos = [await gravar(client, dono, rota, nome="Outro", telefone="+55 (43) 90000-1234", enderecos=[]) for rota in ("clientes", f"clientes/{ana['id']}")]

    assert [(resposta.status_code, resposta.json()) for resposta in repetidos] == [REPETIDO] * 2
    # Gravar o cliente com o telefone que ele já tem não é repetir.
    assert (await gravar(client, dono, f"clientes/{jose['id']}")).json() == jose
    assert (await gravar(client, outra_loja, "clientes")).status_code == 201
    # A recusa não mexeu em nada: a Ana continua com o endereço dela.
    assert await ver(client, dono, "clientes") == [ana, jose]


async def test_dois_cadastros_com_o_mesmo_telefone_ao_mesmo_tempo_criam_um_so(client, dono):
    respostas = await ao_mesmo_tempo(client, dono, {"rota": "clientes"}, {"rota": "clientes", "nome": "Ana", "telefone": "(43) 90000-1234"})

    criado, recusado = sorted(respostas, key=lambda resposta: resposta.status_code)
    assert (criado.status_code, recusado.status_code, recusado.json()) == (201, *REPETIDO)
    assert await ver(client, dono, "clientes") == [criado.json()]


async def test_alterar_troca_os_enderecos_inteiros(client, dono):
    ana = (await gravar(client, dono, "clientes", nome="Ana", telefone="4333334444")).json()
    jose = (await gravar(client, dono, "clientes", enderecos=[ENDERECO, ENDERECO | {"numero": "s/n"}])).json()

    for enderecos in ([ENDERECO | {"numero": "7"}, ENDERECO], [ENDERECO | {"bairro": "Vila Nova"}], []):
        trocado = await gravar(client, dono, f"clientes/{jose['id']}", enderecos=enderecos)
        assert (trocado.status_code, trocado.json()) == (200, jose | {"enderecos": enderecos})
        assert await ver(client, dono, "clientes") == [trocado.json(), ana]


async def test_duas_trocas_do_mesmo_cliente_ao_mesmo_tempo_deixam_uma_delas_inteira(client, dono):
    rota = f"clientes/{(await gravar(client, dono, 'clientes')).json()['id']}"

    # A segunda repete o nome que já estava gravado: mesmo assim ela vale por inteiro, sem ficar com o nome da primeira.
    trocas = await ao_mesmo_tempo(client, dono, {"rota": rota, "nome": "Zé", "enderecos": [ENDERECO | {"numero": "1"}] * 2}, {"rota": rota, "enderecos": [ENDERECO | {"numero": "2"}]})

    assert [resposta.status_code for resposta in trocas] == [200, 200]
    assert await ver(client, dono, "clientes") in [[resposta.json()] for resposta in trocas]


@pytest.mark.parametrize(("busca", "achados"), [
    ("jose", ["José"]), ("  JOSÉ ", ["José"]), ("CONCEICAO", ["José"]), ("ção", ["José"]), ("jose\u0301", ["José"]), ("joão", ["João"]), ("JOAO", ["João"]), ("antonia", ["Antônia"]),
    # Pedaço do telefone, com ou sem pontuação, também com o código do país.
    ("0000123", ["José"]), ("(43) 90000-12", ["José"]), ("0-1234", ["José"]), ("+55 43 90000-1234", ["José"]), ("99", ["Antônia"]),
    # Só algarismos valem para os dois: há "24" no nome de um e no telefone de outra. Com letra no meio, só o nome conta.
    ("24", ["Antônia", "Bar 24"]), ("bar 2", ["Bar 24"]), ("jose 4", []), ("4a", []),
    # Os curingas do banco são texto comum, e com eles o que foi digitado não é telefone.
    ("%", ["100%_"]), ("_", ["100%_"]), ("0%_", ["100%_"]), ("j%e", []), ("jos_", []), ("43%", []), ("4_9", []), ("\\", []), ("/", []), ("-", []), ("ninguém", []),
    ("", ["100%_", "Bar 24", "Antônia", "João", "José"]), ("   ", ["100%_", "Bar 24", "Antônia", "João", "José"]),
])
async def test_busca_por_pedaco_do_nome_ou_do_telefone_sem_diferenciar_maiuscula_nem_acento(client, dono, busca, achados):
    # O João foi gravado com o til separado da letra, como alguns celulares mandam.
    clientes = {"José": ("José Conceição", "43900001234"), "João": ("Joa\u0303o Lima", "4333330000"), "Antônia": ("ANTÔNIA", "43999922455"), "Bar 24": ("Bar 24", "4333331111"), "100%_": ("100%_", "4333335555")}
    apelidos = {(await gravar(client, dono, "clientes", nome=nome, telefone=telefone)).json()["id"]: apelido for apelido, (nome, telefone) in clientes.items()}

    assert [apelidos[cliente["id"]] for cliente in await buscar(client, dono, busca)] == achados


async def test_os_achados_sao_os_vinte_ultimos_como_no_dicionario_e_sem_busca_o_ultimo_cadastrado_vem_primeiro(client, dono):
    nomes = ["Zé 0", "Ana 0", "zeca", "Álvaro", *[f"Bia {numero:02}" for numero in range(15)], "alice", "Élcio", "Eva"]
    for numero, nome in enumerate(nomes):
        assert (await gravar(client, dono, "clientes", nome=nome, telefone=f"43333300{numero:02}")).status_code == 201

    # Os dois mais antigos ficam de fora, mesmo que o nome de um deles viesse na frente.
    assert [cliente["nome"] for cliente in await buscar(client, dono, "433333")] == ["alice", "Álvaro", *nomes[4:19], "Élcio", "Eva", "zeca"]
    assert [cliente["nome"] for cliente in await ver(client, dono, "clientes")] == nomes[:1:-1]


async def test_lista_e_busca_trazem_os_vinte_ultimos_com_as_mesmas_consultas_vazias_ou_cheias(client, dono, engine):
    comandos = anotar_consultas(engine)
    assert await ver(client, dono, "clientes") == [] and len(comandos) == 3
    criados = [(await gravar(client, dono, "clientes", telefone=f"43333300{numero:02}", enderecos=[ENDERECO | {"numero": str(numero)}] * 2)).json() for numero in range(21)]

    for busca in ("", "jose", "433333"):
        comandos.clear()
        # Quem chama, os clientes e os endereços deles: três consultas.
        assert await buscar(client, dono, busca) == criados[:0:-1] and len(comandos) == 3
    assert (await client.get("/api/clientes", params={"busca": "jose\x00"}, headers=dono.cabecalho)).status_code == 422


async def test_cliente_de_uma_loja_nao_existe_para_a_outra(client, dono, outra_loja):
    # A loja enviada no pedido não vale: o cliente fica na loja de quem cadastra.
    jose = (await gravar(client, dono, "clientes", loja_id=outra_loja.loja_id)).json()
    assert await ver(client, outra_loja, "clientes") == await buscar(client, outra_loja, "jose") == await buscar(client, outra_loja, "1234") == []
    dela = (await gravar(client, outra_loja, "clientes", nome="Josefa", enderecos=[])).json()

    # O cliente de outra loja recebe a mesma resposta do que não existe, ou de um número que nem cabe no banco.
    for numero in (jose["id"], 999_999, 0, -1, 2**31, 10**30):
        resposta = await gravar(client, outra_loja, f"clientes/{numero}", nome="Tomado", telefone="4333334444", enderecos=[])
        assert (resposta.status_code, resposta.json()) == (404, {"detail": "Cliente não encontrado"}), numero
    for busca in ("", "jose", "1234"):
        assert (await buscar(client, dono, busca), await buscar(client, outra_loja, busca)) == ([jose], [dela])
