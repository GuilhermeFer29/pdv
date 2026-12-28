"""Dados da loja e cadastro de usuários. Os testes de outra loja falham se `da_loja` perder o filtro por loja."""
import asyncio

import pytest
from fastapi import HTTPException

from app import deps
from app.models import Perfil, User
from tests.ajudas import criar_acesso

LOJA_A = {"nome": "Lanchonete A", "minutos_atraso": 15}
# A senha da Bia tem 8 caracteres, o menor tamanho aceito.
BIA = {"nome": "Bia", "email": "bia@teste.dev", "senha": "senha-08", "perfil": "atendente"}


async def ver(client, quem, rota: str):
    return (await client.get(f"/api/{rota}", headers=quem.cabecalho)).json()


async def alterar_loja(client, quem, **campos):
    return await client.put("/api/loja", json={**LOJA_A, **campos}, headers=quem.cabecalho)


async def cadastrar(client, quem, **campos):
    return await client.post("/api/usuarios", json={**BIA, **campos}, headers=quem.cabecalho)


async def desativar(client, quem, usuario_id):
    return await client.post(f"/api/usuarios/{usuario_id}/desativar", headers=quem.cabecalho)


@pytest.mark.parametrize("perfil", list(Perfil))
async def test_qualquer_perfil_ve_a_loja_e_o_atraso_comeca_em_15_minutos(client, dono, perfil):
    quem = dono if perfil is Perfil.DONO else await criar_acesso("Lanchonete A", perfil, dono.loja_id)

    resposta = await client.get("/api/loja", headers=quem.cabecalho)

    assert resposta.status_code == 200 and resposta.json() == LOJA_A


@pytest.mark.parametrize(("nome", "minutos"), [("Zé", 1), ("x" * 120, 240)], ids=["menores", "maiores"])
async def test_dono_altera_o_nome_e_os_minutos_de_atraso_ate_os_limites(client, dono, nome, minutos):
    resposta = await alterar_loja(client, dono, nome=f"  {nome} ", minutos_atraso=minutos)

    assert resposta.status_code == 200 and resposta.json() == {"nome": nome, "minutos_atraso": minutos}
    assert await ver(client, dono, "loja") == resposta.json()
    assert (await client.get("/api/eu", headers=dono.cabecalho)).json()["loja"] == nome


@pytest.mark.parametrize(
    ("campo", "valor"),
    [("nome", "Z"), ("nome", "   "), ("nome", "x" * 121), ("nome", "Zé\x00"), ("nome", None)]
    + [("minutos_atraso", valor) for valor in (0, 241, 1.5, "20", True, None)],
)
async def test_recusa_nome_ou_minutos_de_atraso_fora_dos_limites_e_a_loja_fica_como_estava(client, dono, campo, valor):
    assert (await alterar_loja(client, dono, **{campo: valor})).status_code == 422
    assert (await client.put("/api/loja", json={}, headers=dono.cabecalho)).status_code == 422
    assert await ver(client, dono, "loja") == LOJA_A


@pytest.mark.parametrize("perfil", [Perfil.ATENDENTE, Perfil.COZINHA])
async def test_atendente_e_cozinha_nao_alteram_a_loja_nem_cadastram_listam_ou_desativam_usuarios(client, dono, perfil):
    quem = await criar_acesso("Lanchonete A", perfil, dono.loja_id)

    recusas = [await alterar_loja(client, quem, nome="Tomada"), await client.get("/api/usuarios", headers=quem.cabecalho)]
    recusas += [await cadastrar(client, quem), await desativar(client, quem, dono.usuario_id)]

    assert [resposta.status_code for resposta in recusas] == [403] * 4
    assert await ver(client, dono, "loja") == LOJA_A
    assert sorted(usuario["email"] for usuario in await ver(client, dono, "usuarios") if usuario["ativo"]) == sorted([dono.email, quem.email])


@pytest.mark.parametrize("rota", ["GET /api/loja", "PUT /api/loja", "GET /api/usuarios", "POST /api/usuarios", "POST /api/usuarios/1/desativar"])
async def test_sem_sessao_ou_com_acesso_desativado_nenhuma_rota_abre(client, dono, rota):
    desativado = await criar_acesso("Lanchonete A", Perfil.DONO, dono.loja_id, ativo=False)

    assert (await client.request(*rota.split())).status_code == 401
    assert (await client.request(*rota.split(), headers=desativado.cabecalho)).status_code == 401


async def test_dono_cadastra_usuario_com_email_em_minusculas_e_a_senha_nunca_volta(client, dono):
    senha_de_128 = "senha-" + "x" * 122
    criado = await cadastrar(client, dono, nome=" Bia ", email=" Bia@Teste.DEV ", senha=senha_de_128)

    bia = {"id": criado.json()["id"], "nome": "Bia", "email": "bia@teste.dev", "perfil": "atendente", "ativo": True}
    quem_cadastrou = {"id": dono.usuario_id, "nome": "dono Lanchonete A", "email": dono.email, "perfil": "dono", "ativo": True}
    # Igualdade exata: a resposta não traz nenhum campo a mais, como a senha embaralhada.
    assert criado.status_code == 201 and criado.json() == bia
    assert await ver(client, dono, "usuarios") == [bia, quem_cadastrou]
    entrou = await client.post("/api/entrar", json={"email": "BIA@teste.dev", "senha": senha_de_128})
    assert entrou.status_code == 200 and (entrou.json()["perfil"], entrou.json()["loja"]) == ("atendente", "Lanchonete A")


async def test_email_nao_se_repete_nem_com_outras_letras_nem_em_outra_loja(client, dono, outra_loja):
    assert (await cadastrar(client, dono)).status_code == 201

    repetidos = [await cadastrar(client, dono, email="BIA@teste.dev"), await cadastrar(client, outra_loja)]
    repetidos += [await cadastrar(client, dono, email=outra_loja.email)]

    assert [resposta.status_code for resposta in repetidos] == [409] * 3
    assert (len(await ver(client, dono, "usuarios")), len(await ver(client, outra_loja, "usuarios"))) == (2, 1)


async def test_dois_cadastros_do_mesmo_email_ao_mesmo_tempo_criam_um_so(client, dono):
    respostas = await asyncio.gather(cadastrar(client, dono), cadastrar(client, dono))

    assert sorted(resposta.status_code for resposta in respostas) == [201, 409]
    assert len(await ver(client, dono, "usuarios")) == 2


@pytest.mark.parametrize(
    ("campo", "valor"),
    [("nome", " B "), ("nome", "x" * 121), ("perfil", "gerente"), ("perfil", None)]
    + [("email", valor) for valor in ("", "sem-arroba", "Bia <bia@teste.dev>", "bia@xn--caf-dma.com", "x" * 250 + "@teste.dev", None)]
    + [("senha", valor) for valor in ("senha-7", "senha-" + "x" * 123, "senha-\x00-nula", None)],
)
async def test_recusa_cadastro_com_dado_errado_sem_repetir_o_que_foi_enviado(client, dono, campo, valor):
    resposta = await cadastrar(client, dono, **{campo: valor})

    assert resposta.status_code == 422
    assert "senha-" not in resposta.text and "bia@" not in resposta.text
    assert (await client.post("/api/usuarios", json={}, headers=dono.cabecalho)).status_code == 422
    assert len(await ver(client, dono, "usuarios")) == 1


async def test_dono_desativa_usuario_que_perde_a_sessao_e_nao_entra_mais(client, dono):
    bia = (await cadastrar(client, dono)).json()
    entrada = {"email": BIA["email"], "senha": BIA["senha"]}
    sessao = {"Authorization": f"Bearer {(await client.post('/api/entrar', json=entrada)).json()['token']}"}
    assert (await client.get("/api/loja", headers=sessao)).status_code == 200

    respostas = [await desativar(client, dono, bia["id"]) for _ in range(2)]

    # A segunda chamada não muda nada e recebe a mesma resposta.
    assert [(resposta.status_code, resposta.json()) for resposta in respostas] == [(200, {**bia, "ativo": False})] * 2
    assert (await client.get("/api/loja", headers=sessao)).status_code == 401
    assert (await client.post("/api/entrar", json=entrada)).status_code == 401
    assert {**bia, "ativo": False} in await ver(client, dono, "usuarios")


async def test_ninguem_desativa_o_proprio_acesso(client, dono):
    resposta = await desativar(client, dono, dono.usuario_id)

    assert resposta.status_code == 422
    assert (await client.get("/api/eu", headers=dono.cabecalho)).status_code == 200


async def test_uma_loja_nao_lista_nao_altera_nem_desativa_nada_da_outra(client, dono, outra_loja):
    # A loja enviada no pedido não vale: o novo usuário fica na loja de quem cadastra.
    assert (await cadastrar(client, dono, loja_id=outra_loja.loja_id)).status_code == 201

    assert [usuario["email"] for usuario in await ver(client, outra_loja, "usuarios")] == [outra_loja.email]
    assert (await alterar_loja(client, outra_loja, nome="Tomada", minutos_atraso=1)).status_code == 200
    assert await ver(client, dono, "loja") == LOJA_A
    # Usuário de outra loja recebe a mesma resposta de um que não existe, ou de um número que nem cabe no banco.
    for usuario_id in (dono.usuario_id, 999_999, 0, 2**31, 10**30):
        resposta = await desativar(client, outra_loja, usuario_id)
        assert (resposta.status_code, resposta.json()) == (404, {"detail": "Usuário não encontrado"}), usuario_id
    assert [usuario["ativo"] for usuario in await ver(client, dono, "usuarios")] == [True, True]


async def test_balcao_e_o_dono_e_o_atendente_e_nunca_a_cozinha():
    usuarios = (User(loja_id=1, nome="x", email="x@teste.dev", senha_hash="x", perfil=perfil) for perfil in Perfil)
    dono, atendente, cozinha = (deps.Contexto(usuario=usuario, loja_id=1) for usuario in usuarios)

    assert await deps.exigir_balcao(dono) is dono and await deps.exigir_balcao(atendente) is atendente
    with pytest.raises(HTTPException) as recusa:
        await deps.exigir_balcao(cozinha)
    assert recusa.value.status_code == 403
