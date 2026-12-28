from datetime import UTC, datetime, timedelta

import pytest
from fastapi.security import HTTPAuthorizationCredentials

from app import database as app_database
from app.deps import get_contexto
from app.models import Perfil
from app.security import VALIDADE, create_access_token
from tests.ajudas import SENHA, criar_acesso, desativar

DONO_A = {"nome": "dono Lanchonete A", "perfil": "dono", "loja": "Lanchonete A"}


async def test_entra_com_email_e_senha_e_recebe_nome_perfil_e_loja(client, dono):
    resposta = await client.post("/api/entrar", json={"email": f"  {dono.email.upper()} ", "senha": SENHA})

    assert resposta.status_code == 200
    corpo = resposta.json()
    assert corpo == {**DONO_A, "token": corpo["token"]}
    eu = await client.get("/api/eu", headers={"Authorization": f"Bearer {corpo['token']}"})
    assert eu.status_code == 200 and eu.json() == DONO_A


async def test_cada_um_ve_a_propria_loja_e_o_proprio_perfil(client, dono, outra_loja):
    cozinha = await criar_acesso("Lanchonete A", Perfil.COZINHA, dono.loja_id)

    assert (await client.get("/api/eu", headers=outra_loja.cabecalho)).json() == {"nome": "dono Mercearia B", "perfil": "dono", "loja": "Mercearia B"}
    assert (await client.get("/api/eu", headers=cozinha.cabecalho)).json() == {"nome": "cozinha Lanchonete A", "perfil": "cozinha", "loja": "Lanchonete A"}


async def test_senha_errada_email_desconhecido_e_acesso_desativado_recebem_a_mesma_resposta(client, dono):
    desativado = await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id, ativo=False)
    tentativas = [
        {"email": dono.email, "senha": "outra-senha"},
        {"email": "ninguem@teste.dev", "senha": SENHA},
        {"email": desativado.email, "senha": SENHA},
    ]

    respostas = [await client.post("/api/entrar", json=tentativa) for tentativa in tentativas]

    assert [resposta.status_code for resposta in respostas] == [401, 401, 401]
    assert [resposta.json() for resposta in respostas] == [{"detail": "E-mail ou senha incorretos"}] * 3


@pytest.mark.parametrize("quem", ["e-mail desconhecido", "acesso desativado"])
async def test_toda_recusa_da_o_mesmo_trabalho_de_uma_senha_errada(client, dono, monkeypatch, quem):
    desativado = await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id, ativo=False)
    email = {"e-mail desconhecido": "ninguem@teste.dev", "acesso desativado": desativado.email}[quem]
    conferidas = []
    # A senha "confere" de propósito: nem assim quem não existe ou foi desativado entra.
    monkeypatch.setattr("app.services.auth.verify_password", lambda senha, guardada: conferidas.append(guardada) or True)

    resposta = await client.post("/api/entrar", json={"email": email, "senha": SENHA})

    assert resposta.status_code == 401
    assert len(conferidas) == 1 and conferidas[0].startswith("$argon2id$")


@pytest.mark.parametrize("campo", ["email", "senha"])
async def test_recusa_email_ou_senha_grandes_demais_ou_ausentes(client, campo):
    certo = {"email": "ana@teste.dev", "senha": SENHA}

    assert (await client.post("/api/entrar", json={**certo, campo: "x" * 300})).status_code == 422
    assert (await client.post("/api/entrar", json={chave: valor for chave, valor in certo.items() if chave != campo})).status_code == 422


@pytest.mark.parametrize("campo", ["email", "senha"])
@pytest.mark.parametrize("estragado", ["\\u0000", "\\ud800"], ids=["caractere nulo", "meio par de caracteres"])
async def test_recusa_texto_que_o_banco_nao_guarda_sem_repetir_o_que_foi_enviado(client, campo, estragado):
    corpo = {"email": "ana@teste.dev", "senha": SENHA, campo: f"segredo{estragado}"}
    cru = "{" + ", ".join(f'"{chave}": "{valor}"' for chave, valor in corpo.items()) + "}"

    resposta = await client.post("/api/entrar", content=cru.encode(), headers={"Content-Type": "application/json"})

    assert resposta.status_code == 422
    assert "segredo" not in resposta.text


async def test_contexto_carrega_a_loja_do_cadastro_e_nao_o_numero_do_usuario(client, dono):
    atendente = await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id)
    credenciais = HTTPAuthorizationCredentials(scheme="Bearer", credentials=atendente.cabecalho["Authorization"].removeprefix("Bearer "))

    async with app_database.async_session_maker() as session:
        contexto = await get_contexto(credenciais, session)

    assert atendente.usuario_id != dono.loja_id
    assert (contexto.usuario.id, contexto.loja_id) == (atendente.usuario_id, dono.loja_id)


@pytest.mark.parametrize("caso", ["sem sessão", "outro tipo de credencial", "sessão falsa", "sessão vencida", "usuário que não existe"])
async def test_sem_sessao_valida_nao_abre(client, dono, caso):
    vencida = create_access_token(dono.usuario_id, agora=datetime.now(UTC) - VALIDADE - timedelta(minutes=1))
    cabecalhos = {
        "sem sessão": {},
        "outro tipo de credencial": {"Authorization": "Basic ZG9ubzpzZW5oYQ=="},
        "sessão falsa": {"Authorization": "Bearer falso"},
        "sessão vencida": {"Authorization": f"Bearer {vencida}"},
        "usuário que não existe": {"Authorization": f"Bearer {create_access_token(999_999)}"},
    }

    resposta = await client.get("/api/eu", headers=cabecalhos[caso])

    assert resposta.status_code == 401
    assert resposta.headers["www-authenticate"] == "Bearer"


async def test_quem_foi_desativado_perde_a_sessao_que_ja_tinha(client, dono):
    assert (await client.get("/api/eu", headers=dono.cabecalho)).status_code == 200

    await desativar(dono.usuario_id)

    assert (await client.get("/api/eu", headers=dono.cabecalho)).status_code == 401
