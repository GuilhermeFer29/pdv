"""Senha nova, para quem esqueceu e para quem quer trocar, a volta de quem foi desativado e os comandos de instalação."""
import asyncio
import os
import pty
import re
import select
import subprocess
import sys
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from threading import Event

import jwt
import pytest
from pydantic import ValidationError

from app.config import Settings, get_settings
from app.models import Perfil, User
from app.security import ALGORITMO, create_access_token, hash_password, verify_password
from tests.ajudas import SENHA, Acesso, criar_acesso, em_fila, enviar, guardado
from tests.test_semear import BACKEND, EMAILS, semear

# Os espaços das pontas fazem parte da senha.
NOVA, OUTRA = "  Zefa, a senha nova ", "Zefa-outra-senha"
COMANDO = [sys.executable, "-m", "scripts.nova_senha"]


async def entrar(client, quem: Acesso, *senhas: str) -> list[int]:
    """O que a entrada responde a cada senha."""
    return [(await client.post("/api/entrar", json={"email": quem.email, "senha": senha})).status_code for senha in senhas]


def com_token(quem: Acesso, token: str) -> Acesso:
    return replace(quem, cabecalho={"Authorization": f"Bearer {token}"})


async def abrir(client, quem: Acesso, senha: str = SENHA) -> Acesso:
    return com_token(quem, (await client.post("/api/entrar", json={"email": quem.email, "senha": senha})).json()["token"])


async def em_tres_aparelhos(client, quem: Acesso) -> list[Acesso]:
    """A pessoa dentro do sistema em dois aparelhos e, no terceiro, com uma sessão de antes da migração, que não dizia a versão."""
    de_antes = jwt.encode({"sub": str(quem.usuario_id), "exp": datetime.now(UTC) + timedelta(hours=1)}, get_settings().jwt_secret, algorithm=ALGORITMO)
    aparelhos = [await abrir(client, quem), await abrir(client, quem), com_token(quem, de_antes)]
    assert await abrem(client, *aparelhos) == [200] * 3
    return aparelhos


async def abrem(client, *sessoes: Acesso) -> list[int]:
    return [(await client.get("/api/eu", headers=sessao.cabecalho)).status_code for sessao in sessoes]


async def criar_senha(client, quem: Acesso, numero: int, senha: object = NOVA):
    return await enviar(client, quem, f"usuarios/{numero}/senha", "PUT", senha=senha)


async def trocar(client, quem: Acesso, atual: object = SENHA, nova: object = NOVA):
    return await enviar(client, quem, "eu/senha", "PUT", senha_atual=atual, senha_nova=nova)


@pytest.fixture
async def bia(dono) -> Acesso:
    return await criar_acesso("Lanchonete A", Perfil.ATENDENTE, dono.loja_id)


@pytest.fixture
async def socia(client, dono) -> Acesso:
    """Outra dona da mesma loja. Quem cadastra é o dono: o e-mail dos atalhos seria igual ao dele."""
    dados = {"nome": "dono Lanchonete A", "email": "socia@teste.dev", "senha": SENHA, "perfil": "dono"}
    numero = (await enviar(client, dono, "usuarios", **dados)).json()["id"]
    return Acesso(dono.loja_id, numero, dados["email"], {"Authorization": f"Bearer {create_access_token(numero)}"})


@pytest.mark.parametrize("perfil", list(Perfil))
async def test_o_dono_cria_uma_senha_para_qualquer_perfil_e_quem_estava_dentro_precisa_entrar_de_novo(client, dono, socia, caplog, perfil):
    quem = socia if perfil is Perfil.DONO else await criar_acesso("Lanchonete A", perfil, dono.loja_id)
    aparelhos = await em_tres_aparelhos(client, quem)
    # Quem esqueceu já tentou demais e está na espera; o dono, a uma recusa dela.
    assert await entrar(client, quem, *[OUTRA] * 6) == [401] * 5 + [429] and await entrar(client, dono, *[OUTRA] * 4) == [401] * 4

    resposta = await criar_senha(client, dono, quem.usuario_id)

    # Igualdade exata: nem a senha nem a embaralhada voltam.
    assert resposta.status_code == 200 and resposta.json() == {"id": quem.usuario_id, "nome": f"{perfil.value} Lanchonete A", "email": quem.email, "perfil": perfil, "ativo": True}
    assert await abrem(client, *aparelhos, dono) == [401] * 3 + [200]
    # A espera acaba junto com a senha antiga, e só a dessa pessoa.
    assert await entrar(client, quem, SENHA, NOVA.strip(), NOVA) == [401, 401, 200] and await entrar(client, dono, OUTRA, OUTRA) == [401, 429]
    assert "Zefa" not in caplog.text + str(await guardado(User))


async def test_o_dono_troca_a_propria_senha_e_so_continua_no_aparelho_em_que_trocou(client, dono, bia, caplog):
    aparelhos = await em_tres_aparelhos(client, dono)

    resposta = await trocar(client, aparelhos[0])

    corpo = resposta.json()
    assert resposta.status_code == 200 and corpo == {"nome": "dono Lanchonete A", "perfil": "dono", "loja": "Lanchonete A", "token": corpo["token"]}
    aqui = com_token(dono, corpo["token"])
    assert await abrem(client, *aparelhos, aqui, bia) == [401] * 3 + [200] * 2 and await entrar(client, dono, SENHA, NOVA) == [401, 200]
    # Trocar de novo no mesmo segundo também derruba a sessão que a primeira troca abriu.
    assert (await trocar(client, aqui, NOVA, OUTRA)).status_code == 200 and await abrem(client, aqui) == [401]
    assert "Zefa" not in caplog.text + str(await guardado(User))


async def test_a_senha_atual_errada_conta_como_tentativa_de_entrada_com_a_mesma_espera(client, dono, monkeypatch):
    # A senha certa zera a conta, como na entrada: sem isso, a segunda recusa seguinte já seria uma espera.
    assert [(await trocar(client, dono, OUTRA)).status_code for _ in range(4)] == [403] * 4
    dono = com_token(dono, (await trocar(client, dono)).json()["token"])

    recusas = [await trocar(client, dono, SENHA, OUTRA) for _ in range(3)]
    assert [(recusa.status_code, recusa.json()["detail"]) for recusa in recusas] == [(403, "A senha atual não confere, e nada mudou. Confira e tente de novo.")] * 3
    assert await entrar(client, dono, SENHA, SENHA) == [401] * 2
    conferidas = []
    monkeypatch.setattr("app.services.auth.verify_password", lambda *senhas: conferidas.append(senhas) or True)
    espera = await trocar(client, dono, NOVA, OUTRA)

    assert (espera.status_code, espera.json(), await entrar(client, dono, NOVA), conferidas) == (429, {"detail": "Muitas tentativas. Tente de novo em 15 minutos."}, [429], [])
    assert 890 < int(espera.headers["retry-after"]) <= 900
    # Quem já está dentro continua, e nada mudou.
    assert await abrem(client, dono) == [200] and verify_password(NOVA, (await guardado(User))[0]["senha_hash"])


async def test_so_o_dono_cria_troca_e_reativa_so_com_sessao_e_so_na_loja_dele(client, dono, outra_loja, bia):
    cozinha, parado = await criar_acesso("Lanchonete A", Perfil.COZINHA, dono.loja_id), await criar_acesso("Lanchonete A", Perfil.COZINHA, dono.loja_id, ativo=False)
    antes = await guardado(User)

    for quem, status in ((bia, 403), (cozinha, 403), (parado, 401), (replace(dono, cabecalho={}), 401)):
        recusas = [await criar_senha(client, quem, quem.usuario_id), await criar_senha(client, quem, dono.usuario_id), await trocar(client, quem), await enviar(client, quem, f"usuarios/{parado.usuario_id}/reativar")]
        assert [recusa.status_code for recusa in recusas] == [status] * 4, quem.email
    # Quem é de outra loja recebe a mesma resposta de quem não existe, ou de um número que nem cabe no banco.
    for numero in (parado.usuario_id, dono.usuario_id, 999_999, 0, 2**31, 10**30):
        for recusa in (await criar_senha(client, outra_loja, numero), await enviar(client, outra_loja, f"usuarios/{numero}/reativar")):
            assert (recusa.status_code, recusa.json()) == (404, {"detail": "Usuário não encontrado"}), numero
    # Nem o dono cria a própria senha sem dizer a atual.
    sem_a_atual = await criar_senha(client, dono, dono.usuario_id)
    assert (sem_a_atual.status_code, sem_a_atual.json()) == (422, {"detail": "Para trocar a sua própria senha, envie também a atual"})
    assert await guardado(User) == antes


async def test_a_senha_nova_tem_de_8_a_128_letras_e_a_recusada_nao_volta_no_erro(client, dono, bia):
    antes = await guardado(User)
    for senha in ("Zefa-07", "Zefa" * 32 + "x", "Zefa-nula\x00", None, 12345678):
        for recusa in (await criar_senha(client, dono, bia.usuario_id, senha), await trocar(client, dono, SENHA, senha), await trocar(client, dono, "Zefa" * 33)):
            assert recusa.status_code == 422 and "Zefa" not in recusa.text and "12345678" not in recusa.text
    assert await guardado(User) == antes

    for atual, senha in ((SENHA, "Zefa-008"), ("Zefa-008", "Zefa" * 32)):
        assert (await criar_senha(client, dono, bia.usuario_id, senha)).status_code == 200 and await entrar(client, bia, senha) == [200]
        dono = com_token(dono, (await trocar(client, dono, atual, senha)).json()["token"])
        assert await entrar(client, dono, senha) == [200]


async def test_quem_foi_reativado_entra_com_a_senha_e_a_sessao_antiga_nao_volta_a_valer(client, dono, bia):
    # A segunda pessoa foi desativada antes da migração.
    aparelhos, parado = await em_tres_aparelhos(client, bia), await criar_acesso("Lanchonete A", Perfil.COZINHA, dono.loja_id, ativo=False)
    await enviar(client, dono, f"usuarios/{bia.usuario_id}/desativar")
    # Quem está desativado pode ganhar uma senha, mas continua de fora.
    assert (await criar_senha(client, dono, bia.usuario_id)).json()["ativo"] is False and await entrar(client, bia, NOVA) == [401]

    resposta, _ = [await enviar(client, dono, f"usuarios/{quem.usuario_id}/reativar") for quem in (bia, parado)]

    assert (resposta.status_code, resposta.json()) == (200, {"id": bia.usuario_id, "nome": "atendente Lanchonete A", "email": bia.email, "perfil": "atendente", "ativo": True})
    assert await abrem(client, *aparelhos, parado) == [401] * 4 and await entrar(client, parado, SENHA) == [200]
    de_volta = await abrir(client, bia, NOVA)
    # Repetir não muda nada, nem tira quem já voltou.
    assert (await enviar(client, dono, f"usuarios/{bia.usuario_id}/reativar")).json() == resposta.json() and await abrem(client, de_volta) == [200]


@pytest.mark.parametrize("mudanca", ["senha", "desativar e reativar"])
async def test_a_entrada_que_estava_a_caminho_com_a_senha_antiga_nao_abre_sessao_que_valha(client, dono, bia, monkeypatch, mudanca):
    conferindo, pode_acabar = Event(), Event()
    monkeypatch.setattr("app.services.auth.verify_password", lambda *senhas: conferindo.set() or verify_password(*senhas) and pode_acabar.wait(10))
    entrando = asyncio.create_task(client.post("/api/entrar", json={"email": bia.email, "senha": SENHA}))
    try:
        # A mudança não espera por quem ainda confere a senha.
        async with asyncio.timeout(10):
            assert await asyncio.to_thread(conferindo.wait, 5)
            respostas = [await criar_senha(client, dono, bia.usuario_id)] if mudanca == "senha" else [await enviar(client, dono, f"usuarios/{bia.usuario_id}/{passo}") for passo in ("desativar", "reativar")]
    finally:
        pode_acabar.set()

    assert {resposta.status_code for resposta in [*respostas, await entrando]} == {200} and await abrem(client, com_token(bia, (await entrando).json()["token"])) == [401]


async def test_quem_troca_a_propria_senha_nao_desfaz_a_que_outro_dono_criou_enquanto_isso(client, dono, socia, monkeypatch):
    embaralhando, pode_acabar = Event(), Event()
    monkeypatch.setattr("app.services.auth.hash_password", lambda senha: hash_password(senha) if senha != NOVA or embaralhando.set() or pode_acabar.wait(10) else "")
    trocando = asyncio.create_task(trocar(client, dono))
    try:
        # Com a senha atual já conferida e a nova sendo embaralhada, a linha do dono está livre.
        async with asyncio.timeout(10):
            assert await asyncio.to_thread(embaralhando.wait, 5)
            criada = await criar_senha(client, socia, dono.usuario_id, OUTRA)
    finally:
        pode_acabar.set()

    assert (criada.status_code, (await trocando).status_code) == (200, 401) and await entrar(client, dono, NOVA, OUTRA) == [401, 200]


@pytest.mark.parametrize(("ativo", "passos", "versao"), [(True, ("senha", "senha"), 2), (True, ("senha", "desativar"), 2), (True, ("desativar", "senha"), 2), (False, ("reativar", "reativar"), 1)])
async def test_duas_mudancas_ao_mesmo_tempo_contam_as_duas_e_a_repetida_conta_uma(client, dono, ativo, passos, versao):
    numero = (await criar_acesso("Lanchonete A", Perfil.COZINHA, dono.loja_id, ativo=ativo)).usuario_id

    respostas = await em_fila({"id": numero}, *[criar_senha(client, dono, numero) if passo == "senha" else enviar(client, dono, f"usuarios/{numero}/{passo}") for passo in passos], tabela=User)

    guardada = (await guardado(User))[-1]
    assert [resposta.status_code for resposta in respostas] == [200, 200] and (guardada["versao_da_sessao"], guardada["ativo"]) == (versao, "desativar" not in passos)


@pytest.mark.parametrize("pedido", ["reativar", "desativar", "senha", "cadastro"])
@pytest.mark.parametrize("perdeu", ["desativar", "senha"])
async def test_quem_acabou_de_perder_o_acesso_nao_muda_mais_nada_com_o_pedido_que_ja_estava_a_caminho(client, dono, socia, perdeu, pedido):
    antes = await guardado(User)
    tirar = criar_senha(client, dono, socia.usuario_id) if perdeu == "senha" else enviar(client, dono, f"usuarios/{socia.usuario_id}/desativar")
    pedidos = {
        "reativar": lambda: enviar(client, socia, f"usuarios/{socia.usuario_id}/reativar"),
        "desativar": lambda: enviar(client, socia, f"usuarios/{dono.usuario_id}/desativar"),
        "senha": lambda: criar_senha(client, socia, dono.usuario_id, OUTRA),
        "cadastro": lambda: enviar(client, socia, "usuarios", nome="Dona nova", email="nova@teste.dev", senha=OUTRA, perfil="dono"),
    }

    respostas = await em_fila({"id": socia.usuario_id}, tirar, pedidos[pedido](), tabela=User)

    # O outro dono continua igual, ninguém entrou no cadastro, e a sócia ficou como ele a deixou.
    do_dono, da_socia = await guardado(User)
    assert [resposta.status_code for resposta in respostas] == [200, 401] and do_dono == antes[0]
    assert (da_socia["ativo"], da_socia["versao_da_sessao"]) == (perdeu == "senha", 1) and await abrem(client, socia) == [401]


def nova_senha(*linhas: str, argumentos: tuple[str, ...] = ()) -> subprocess.CompletedProcess[str]:
    """Roda o comando com as respostas pela entrada padrão, e confere que a senha não apareceu na tela."""
    rodada = subprocess.run([*COMANDO, *argumentos], cwd=BACKEND, input="".join(f"{linha}\n" for linha in linhas), capture_output=True, text=True, timeout=60)
    assert "Zefa" not in rodada.stdout + rodada.stderr and "Traceback" not in rodada.stderr
    return rodada


async def test_o_dono_que_esqueceu_cria_a_senha_pelo_comando_que_diz_o_que_aconteceu(client, dono, outra_loja, bia):
    aparelhos = await em_tres_aparelhos(client, dono)
    await enviar(client, dono, f"usuarios/{bia.usuario_id}/desativar")
    assert await entrar(client, dono, *[OUTRA] * 6) == [401] * 5 + [429]
    antes = await guardado(User)

    recusas = {
        "Ninguém entra no sistema com o e-mail ninguem@teste.dev": nova_senha("ninguem@teste.dev", NOVA), "de 8 a 128 letras": nova_senha(dono.email, "Zefa-07"),
        "Faltou responder": nova_senha(dono.email), "sem nada depois": nova_senha(dono.email, NOVA, argumentos=("Zefa-na-linha",)),
    }
    for motivo, rodada in recusas.items():
        assert rodada.returncode != 0 and motivo in rodada.stderr and "Nada mudou" in rodada.stderr
    assert await guardado(User) == antes

    trocada, de_desativado = nova_senha(f" {dono.email.upper()} ", NOVA), nova_senha(bia.email, NOVA)

    assert trocada.returncode == 0 and f"A senha de {dono.email} foi trocada. Entre" in trocada.stdout, trocada.stderr
    assert await abrem(client, *aparelhos, outra_loja) == [401] * 3 + [200] and await entrar(client, dono, NOVA) == [200] == await entrar(client, outra_loja, SENHA)
    assert de_desativado.returncode == 0 and "este acesso está desativado" in de_desativado.stdout and await entrar(client, bia, NOVA) == [401]


async def test_no_terminal_a_senha_digitada_no_comando_nao_aparece(client, dono):
    terminal, do_comando = pty.openpty()
    processo, tela = subprocess.Popen(COMANDO, cwd=BACKEND, stdin=do_comando, stdout=do_comando, stderr=do_comando, start_new_session=True), ""

    for espera, resposta in (("E-mail", dono.email), ("Senha nova", NOVA), ("foi trocada", "")):
        while espera not in tela:
            assert select.select([terminal], [], [], 30)[0], tela
            tela += os.read(terminal, 4096).decode(errors="ignore")
        os.write(terminal, f"{resposta}\n".encode())

    # O e-mail aparece enquanto se digita; a senha, não.
    assert processo.wait(30) == 0 and dono.email in tela and "Zefa" not in tela and await entrar(client, dono, NOVA) == [200]


# As pastas dos testes têm o seu próprio `.env`, para nenhum ler o de verdade.
@pytest.mark.parametrize(("no_terminal", "no_env", "vale"), [
    (None, f"SENHA_INICIAL='{OUTRA} #1'", f"{OUTRA} #1"), ("Zefa-do-terminal", f"SENHA_INICIAL={OUTRA}", "Zefa-do-terminal"),
    ("", f"SENHA_INICIAL={OUTRA}", None), (None, "SENHA_INICIAL=Zefa-07", None), (None, (BACKEND / ".env.example").read_text(), None),
], ids=["só no .env", "nos dois", "vazia no terminal", "curta no .env", "o exemplo sem preencher"])
async def test_a_senha_da_loja_de_exemplo_vem_do_terminal_ou_se_faltar_do_env(client, tmp_path, no_terminal, no_env, vale):
    (tmp_path / ".env").write_text(no_env)

    rodada = semear(no_terminal, tmp_path)

    assert "Zefa" not in rodada.stdout + rodada.stderr
    if vale:
        assert rodada.returncode == 0 and (await client.post("/api/entrar", json={"email": EMAILS[Perfil.DONO], "senha": vale})).status_code == 200
    else:
        assert rodada.returncode != 0 and all(lugar in rodada.stderr for lugar in ("SENHA_INICIAL", "terminal", ".env")) and await guardado(User) == []


def test_a_api_nao_le_a_senha_inicial_nem_a_mostra_quando_falta_o_segredo(tmp_path, monkeypatch):
    (tmp_path / ".env").write_text(f"SENHA_INICIAL={OUTRA}\n")
    assert "Zefa" not in repr(vars(Settings(_env_file=tmp_path / ".env")))
    monkeypatch.delenv("JWT_SECRET")
    with pytest.raises(ValidationError) as erro:
        Settings(_env_file=tmp_path / ".env")
    assert "jwt_secret" in str(erro.value) and "Zefa" not in str(erro.value)


def test_o_readme_explica_os_dois_jeitos_e_o_comando_dele_nao_corta_os_espacos():
    readme, exemplo = (BACKEND.parent / "README.md").read_text(), (BACKEND / ".env.example").read_text()
    [leitura] = re.findall(r"\(cd backend && (.*?read .*? SENHA_INICIAL) &&", readme)

    lida = subprocess.run(["bash", "-c", f'{leitura}; printf %s "$SENHA_INICIAL"'], input=f"{NOVA}\n", capture_output=True, text=True)

    assert lida.stdout == NOVA and "`SENHA_INICIAL` no `backend/.env`" in readme and "scripts.nova_senha" in readme and "\nSENHA_INICIAL=\n" in exemplo
