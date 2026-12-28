"""O limite de senhas erradas na entrada."""
import asyncio
import hashlib
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import text

from app.models import Perfil
from tests.ajudas import SENHA, criar_acesso

ERRADA = "outra-senha"
NINGUEM = "ninguem@teste.dev"


class Relogio:
    """O relógio da regra: parado, só anda quando o teste manda."""

    instante = datetime(2026, 1, 1, 12, tzinfo=UTC)

    def avancar(self, **tempo: float) -> None:
        self.instante += timedelta(**tempo)


@pytest.fixture
def relogio(monkeypatch) -> Relogio:
    relogio = Relogio()
    monkeypatch.setattr("app.services.auth.agora", lambda: relogio.instante)
    return relogio


async def tentar(client, email: str, senha: str = ERRADA):
    return await client.post("/api/entrar", json={"email": email, "senha": senha})


async def errar(client, email: str, vezes: int) -> None:
    for _ in range(vezes):
        assert (await tentar(client, email)).status_code == 401


async def ler_tabela(engine) -> list[str]:
    """Cada linha guardada, com todas as colunas, em texto."""
    async with engine.connect() as conn:
        return [str(tuple(linha)) for linha in await conn.execute(text("SELECT * FROM entradas_recusadas"))]


async def test_depois_de_cinco_senhas_erradas_nem_a_certa_entra(client, dono):
    await errar(client, dono.email, 5)

    assert (await tentar(client, dono.email, SENHA)).status_code == 429
    assert (await tentar(client, dono.email)).status_code == 429


@pytest.mark.parametrize(("passou", "segundos", "espera"), [
    ({}, "900", "15 minutos"),
    ({"minutes": 3}, "720", "12 minutos"),
    ({"minutes": 13, "seconds": 59}, "61", "2 minutos"),
    ({"minutes": 14}, "60", "1 minuto"),
    ({"minutes": 14, "seconds": 59.5}, "1", "1 minuto"),
])
async def test_a_recusa_diz_quanto_esperar_em_segundos_inteiros_e_em_minutos_para_cima(client, dono, relogio, passou, segundos, espera):
    await errar(client, dono.email, 5)
    relogio.avancar(**passou)

    resposta = await tentar(client, dono.email, SENHA)

    assert resposta.status_code == 429
    assert resposta.headers["retry-after"] == segundos
    assert resposta.json() == {"detail": f"Muitas tentativas. Tente de novo em {espera}."}


async def test_a_espera_acaba_quando_a_mais_antiga_das_cinco_completa_quinze_minutos(client, dono, relogio):
    fim_da_espera = relogio.instante + timedelta(minutes=15)
    # Uma senha errada por minuto, do minuto 0 ao 4.
    for _ in range(5):
        await errar(client, dono.email, 1)
        relogio.avancar(minutes=1)
    # Insistir durante a espera não a aumenta: todas apontam para o mesmo fim, o minuto 15.
    for falta in (600, 300, 1):
        relogio.instante = fim_da_espera - timedelta(seconds=falta)
        assert (await tentar(client, dono.email)).headers["retry-after"] == str(falta)
    relogio.instante = fim_da_espera

    # No minuto 15 cabe uma tentativa; errada, a espera passa a contar da segunda mais antiga, a do minuto 1.
    await errar(client, dono.email, 1)
    assert (await tentar(client, dono.email, SENHA)).headers["retry-after"] == "60"
    relogio.avancar(minutes=1)
    assert (await tentar(client, dono.email, SENHA)).status_code == 200


async def test_entrar_com_a_senha_certa_zera_a_conta(client, dono):
    for _ in range(2):
        await errar(client, dono.email, 4)
        assert (await tentar(client, dono.email, SENHA)).status_code == 200


async def test_quem_nao_tem_cadastro_ou_foi_desativado_recebe_as_mesmas_respostas_de_quem_tem(client, dono, relogio):
    desativado = await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id, ativo=False)
    respostas = {}
    for email, senha in ((dono.email, ERRADA), (NINGUEM, ERRADA), (desativado.email, SENHA)):
        recebidas = [await tentar(client, email, senha) for _ in range(7)]
        respostas[email] = [(resposta.status_code, resposta.text, dict(resposta.headers)) for resposta in recebidas]

    assert [status for status, *_ in respostas[dono.email]] == [401] * 5 + [429] * 2
    assert respostas[NINGUEM] == respostas[dono.email]
    assert respostas[desativado.email] == respostas[dono.email]


async def test_maiusculas_e_espacos_contam_como_o_mesmo_email(client, dono):
    for escrito in (dono.email, dono.email.upper(), f"  {dono.email}", f"{dono.email} ", f" {dono.email.title()} "):
        await errar(client, escrito, 1)

    assert (await tentar(client, dono.email, SENHA)).status_code == 429


async def test_a_espera_e_so_daquele_email_e_quem_ja_esta_dentro_continua(client, dono, outra_loja):
    await errar(client, dono.email, 5)
    assert (await tentar(client, dono.email, SENHA)).status_code == 429

    assert (await client.get("/api/eu", headers=dono.cabecalho)).status_code == 200
    assert (await tentar(client, outra_loja.email, SENHA)).status_code == 200


@pytest.mark.parametrize("ja_erradas", [4, 0])
@pytest.mark.parametrize("cadastrado", [True, False], ids=["com cadastro", "sem cadastro"])
async def test_dez_tentativas_ao_mesmo_tempo_nao_testam_mais_senhas_que_o_limite(client, dono, monkeypatch, cadastrado, ja_erradas):
    email = dono.email if cadastrado else NINGUEM
    await errar(client, email, ja_erradas)
    # Abre antes uma conexão com o banco para cada uma: sem isso, a segunda ainda estaria abrindo a sua quando a primeira acabasse.
    await asyncio.gather(*[client.get("/api/eu", headers=dono.cabecalho) for _ in range(10)])
    conferidas = []
    monkeypatch.setattr("app.services.auth.verify_password", lambda senha, guardada: conferidas.append(senha) or False)

    respostas = await asyncio.gather(*[tentar(client, email, f"palpite-{numero}") for numero in range(10)])

    cabem = 5 - ja_erradas
    assert sorted(resposta.status_code for resposta in respostas) == [401] * cabem + [429] * (10 - cabem)
    assert len(conferidas) == cabem


async def test_a_conta_fica_no_banco_sem_o_que_foi_digitado(client, engine):
    # A pessoa digitou a senha no campo do e-mail.
    digitado = "Minha-Senha-Secreta"
    await errar(client, digitado, 5)

    linhas = await ler_tabela(engine)
    assert len(linhas) == 5
    # Nem o resumo simples do e-mail, que se descobre testando palavras fora daqui.
    for proibido in (digitado.lower(), ERRADA, hashlib.sha256(digitado.lower().encode()).hexdigest()):
        assert proibido not in " ".join(linhas).lower()
    # Nada fica na memória da API: sem as linhas do banco, a espera acaba.
    async with engine.begin() as conn:
        await conn.execute(text("DELETE FROM entradas_recusadas"))
    assert (await tentar(client, digitado)).status_code == 401


async def test_cada_tentativa_apaga_o_que_passou_de_quinze_minutos_de_qualquer_email(client, dono, outra_loja, engine, relogio):
    await errar(client, NINGUEM, 2)
    relogio.avancar(minutes=1)
    await errar(client, dono.email, 5)
    assert len(await ler_tabela(engine)) == 7
    relogio.avancar(minutes=14)

    # A recusada durante a espera apaga as duas do minuto 0; a que entra, um minuto depois, apaga as outras cinco.
    assert (await tentar(client, dono.email)).status_code == 429
    assert len(await ler_tabela(engine)) == 5
    relogio.avancar(minutes=1)
    assert (await tentar(client, outra_loja.email, SENHA)).status_code == 200
    assert await ler_tabela(engine) == []
