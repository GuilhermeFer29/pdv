"""O comando `uv run python -m scripts.semear`, rodado como se digita em `backend/`, e o que os três usuários encontram ao entrar."""
import asyncio
import os
import secrets
import subprocess
import sys
from pathlib import Path

import pytest
from sqlalchemy import text
from sqlmodel import SQLModel, select

from app import database as app_database
from app.models import Perfil, Store
from tests.ajudas import Acesso, criar_acesso, gravar, lancar, ver

BACKEND = Path(__file__).parents[1]
EMAILS = {perfil: f"{perfil.value}@lanchonete.example" for perfil in Perfil}
# Sorteada a cada rodada: achá-la na tela ou num arquivo é prova de que o comando a deixou lá.
SENHA = secrets.token_urlsafe(12)


def semear(senha: str | None = SENHA, pasta: Path = BACKEND, **outras: str) -> subprocess.CompletedProcess[str]:
    """Roda o comando com a senha na variável, ou sem a variável, e confere que a senha não apareceu na tela, nem quando ele falha. O `.env` lido é o da `pasta`."""
    ambiente = {nome: valor for nome, valor in os.environ.items() if nome != "SENHA_INICIAL"} | ({} if senha is None else {"SENHA_INICIAL": senha}) | {"PYTHONPATH": str(BACKEND)} | outras
    rodada = subprocess.run([sys.executable, "-m", "scripts.semear"], cwd=pasta, env=ambiente, capture_output=True, text=True)
    assert not senha or senha not in rodada.stdout + rodada.stderr
    return rodada


async def tudo() -> dict[str, list[tuple]]:
    """Todas as linhas de todas as tabelas que têm alguma."""
    async with app_database.async_session_maker() as session:
        linhas = {tabela.name: [tuple(linha) for linha in await session.exec(select(tabela).order_by(tabela.c.id))] for tabela in SQLModel.metadata.sorted_tables}
    return {tabela: achadas for tabela, achadas in linhas.items() if achadas}


async def mandar(comando: str) -> None:
    async with app_database.async_session_maker() as session:
        await session.exec(text(comando))
        await session.commit()


async def entrar(client, perfil: Perfil, senha: str = SENHA):
    return await client.post("/api/entrar", json={"email": EMAILS[perfil], "senha": senha})


async def sessao(client, perfil: Perfil = Perfil.DONO) -> Acesso:
    entrada = await entrar(client, perfil)
    assert entrada.status_code == 200, entrada.text
    return Acesso(loja_id=0, usuario_id=0, email=EMAILS[perfil], cabecalho={"Authorization": f"Bearer {entrada.json()['token']}"})


async def test_cria_a_loja_e_os_tres_entram_com_a_senha_da_variavel_e_os_emails_que_o_comando_diz(client):
    rodada = semear()

    assert rodada.returncode == 0, rodada.stderr
    # O comando termina com os três e-mails, um por linha.
    assert [linha.split()[-1] for linha in rodada.stdout.splitlines()[-3:]] == [EMAILS[perfil] for perfil in (Perfil.DONO, Perfil.ATENDENTE, Perfil.COZINHA)]
    for perfil in Perfil:
        entrada = (await entrar(client, perfil)).json()
        assert (entrada["perfil"], entrada["loja"]) == (perfil, "Lanchonete Modelo")
    usuarios = await ver(client, await sessao(client), "usuarios")
    assert sorted((usuario["perfil"], usuario["email"], usuario["ativo"]) for usuario in usuarios) == sorted((perfil, email, True) for perfil, email in EMAILS.items())


async def test_as_categorias_e_os_produtos_mostram_cada_recurso_do_cadastro(client):
    semear()
    dono = await sessao(client)
    categorias = {categoria["id"]: categoria for categoria in await ver(client, dono, "categorias")}
    produtos = await ver(client, dono, "produtos")

    assert [(categoria["nome"], categoria["controla_estoque"]) for categoria in categorias.values()] == [("Lanches", False), ("Porções", False), ("Bebidas", True), ("Ingredientes", True)]
    assert 13 <= len(produtos) <= 17 and {produto["categoria_id"] for produto in produtos} == set(categorias)
    vendidos = {produto["id"]: produto for produto in produtos if produto["vendavel"]}
    # Tudo o que se vende tem preço; só os ingredientes ficam fora da venda.
    assert all(produto["ativo"] and produto["preco_centavos"] > 0 for produto in vendidos.values())
    assert {categorias[produto["categoria_id"]]["nome"] for produto in produtos if produto["id"] not in vendidos} == {"Ingredientes"}
    assert any("sem cebola" in produto["remocoes"] for produto in vendidos.values()) and any(produto["adicionais"] for produto in vendidos.values())
    [composto] = [produto for produto in produtos if produto["tipo"] == "composto"]
    assert len(composto["receita"]) > 1 and {item["ingrediente_id"] for item in composto["receita"]}.isdisjoint(vendidos)


async def test_so_as_bebidas_tem_estoque_contado_uma_acabando_e_uma_esgotada(client):
    semear()
    dono = await sessao(client)
    [bebidas] = [categoria["id"] for categoria in await ver(client, dono, "categorias") if categoria["nome"] == "Bebidas"]
    situacoes = {produto["id"]: produto["situacao"] for produto in await ver(client, dono, "produtos") if produto["categoria_id"] == bebidas}
    movimentos = await ver(client, dono, "estoque/movimentos")

    assert sorted(situacoes.values()) == ["acabando", "esgotado"] + ["ok"] * (len(situacoes) - 2) and len(situacoes) > 2
    # Uma contagem para cada bebida, e nada além disso.
    assert sorted((movimento["produto_id"], movimento["tipo"]) for movimento in movimentos) == [(numero, "contagem") for numero in sorted(situacoes)]
    # No estoque os três estados também aparecem; os ingredientes esperam a primeira contagem.
    assert {saldo["situacao"] for saldo in await ver(client, dono, "estoque/saldos") if saldo["categoria_id"] == bebidas} == {"ok", "acabando", "esgotado"}


async def test_ha_tres_clientes_inventados_com_endereco(client):
    semear()
    clientes = await ver(client, await sessao(client, Perfil.ATENDENTE), "clientes")

    assert len(clientes) == 3 and all(cliente["enderecos"] for cliente in clientes)
    # O DDD 29 não existe no Brasil: o telefone não é de ninguém.
    assert all(cliente["telefone"].startswith("29") for cliente in clientes)


async def test_tudo_o_que_o_comando_grava_a_tela_tambem_aceitaria(client):
    semear()
    dono, antes = await sessao(client), await tudo()

    for rota in ("categorias", "produtos", "clientes"):
        for cadastro in await ver(client, dono, rota):
            regravado = await gravar(client, dono, f"{rota}/{cadastro['id']}", **cadastro)
            assert (regravado.status_code, regravado.json()) == (200, cadastro)
    assert (await tudo())["produtos"] == antes["produtos"]


@pytest.mark.parametrize("senha", [None, "", "1234567", "x" * 129])
async def test_sem_a_senha_ou_com_senha_fora_da_regra_nada_e_gravado_e_o_comando_diz_o_que_falta(client, tmp_path, senha):
    # Numa pasta vazia: o `.env` de quem roda os testes pode ter a senha.
    rodada = semear(senha, tmp_path)

    assert rodada.returncode != 0 and "SENHA_INICIAL" in rodada.stderr and "8" in rodada.stderr
    # Uma frase para quem digitou, e não um erro de programa.
    assert "Traceback" not in rodada.stderr and rodada.stdout == ""
    assert await tudo() == {}


@pytest.mark.parametrize("resposta", [None, b"", b"E\x00\x00\x00\x1cSFATAL\x00C57P03\x00MLigando\x00\x00"], ids=["desligado", "desliga na cara", "ainda ligando"])
async def test_com_o_banco_fora_do_ar_o_comando_diz_como_ligar(client, resposta):
    async def atender(chegada, saida) -> None:
        # O comando pergunta primeiro se a conversa é cifrada. O banco diz que não, ouve quem quer entrar e responde.
        await chegada.read(8)
        saida.write(b"N")
        await chegada.read(1024)
        saida.write(resposta)
        saida.close()

    banco = await asyncio.start_server(atender, "127.0.0.1", 0)
    porta = banco.sockets[0].getsockname()[1]
    if resposta is None:
        banco.close()
    rodada = await asyncio.to_thread(semear, DATABASE_URL=f"postgresql+asyncpg://pdv:pdv-local@127.0.0.1:{porta}/pdv_teste")
    banco.close()

    assert (rodada.returncode, rodada.stdout) == (1, "")
    assert rodada.stderr == "O banco de dados não respondeu. Na pasta do projeto, rode `docker compose up -d --wait postgres` e depois este comando de novo.\n"


@pytest.mark.parametrize(("falta", "volta"), [("usuarios RENAME TO outra", "outra RENAME TO usuarios"), ("usuarios RENAME perfil TO outra", "usuarios RENAME outra TO perfil")], ids=["tabela", "coluna"])
async def test_sem_as_tabelas_ou_com_elas_antigas_o_comando_manda_rodar_as_migracoes(client, falta, volta):
    await mandar(f"ALTER TABLE {falta}")
    try:
        rodada = semear()
    finally:
        await mandar(f"ALTER TABLE {volta}")

    assert (rodada.returncode, rodada.stdout, await tudo()) == (1, "", {})
    assert rodada.stderr == "Faltam tabelas neste banco, ou elas são de uma versão antiga. Em `backend/`, rode `uv run alembic upgrade head` e depois este comando de novo.\n"


async def test_senha_de_oito_letras_serve_e_nao_fica_em_arquivo_do_projeto_nem_aberta_no_banco(client):
    senha = secrets.token_urlsafe(6)
    assert semear(senha).returncode == 0

    assert (await entrar(client, Perfil.COZINHA, senha)).status_code == 200
    assert senha not in str(await tudo())
    arquivos = [arquivo for arquivo in BACKEND.rglob("*") if arquivo.is_file() and ".venv" not in arquivo.parts]
    assert arquivos and not [arquivo for arquivo in arquivos if senha.encode() in arquivo.read_bytes()]


async def test_rodar_de_novo_nao_duplica_nem_desfaz_o_que_foi_mudado_depois(client):
    semear()
    dono = await sessao(client)
    produto, categoria, cliente = [(await ver(client, dono, rota))[0] for rota in ("produtos", "categorias", "clientes")]
    [agua] = [produto for produto in await ver(client, dono, "produtos") if produto["situacao"] == "acabando"]
    [cozinha] = [usuario["id"] for usuario in await ver(client, dono, "usuarios") if usuario["perfil"] == "cozinha"]
    # O dono muda um pouco de tudo, até o nome da loja.
    mudancas = [await client.put("/api/loja", json={"nome": "Lanchonete da Esquina", "minutos_atraso": 30}, headers=dono.cabecalho)]
    mudancas += [await gravar(client, dono, f"produtos/{produto['id']}", **produto | {"nome": "Outro nome", "preco_centavos": 1})]
    mudancas += [await gravar(client, dono, f"categorias/{categoria['id']}", **categoria | {"nome": "Outra"})]
    mudancas += [await gravar(client, dono, f"clientes/{cliente['id']}", **cliente | {"nome": "Outra pessoa", "enderecos": []})]
    mudancas += [await lancar(client, dono, "entradas", agua, 50_000), await client.post(f"/api/usuarios/{cozinha}/desativar", headers=dono.cabecalho)]
    assert [mudanca.status_code for mudanca in mudancas] == [200, 200, 200, 200, 201, 200]
    antes = await tudo()

    repeticoes = [semear(), semear("outra-senha-comprida")]

    assert [rodada.returncode for rodada in repeticoes] == [0, 0], repeticoes
    assert all(email in rodada.stdout for rodada in repeticoes for email in EMAILS.values())
    assert await tudo() == antes
    # A senha também continua a da primeira vez.
    assert [(await entrar(client, Perfil.DONO, senha)).status_code for senha in (SENHA, "outra-senha-comprida")] == [200, 401]


@pytest.mark.parametrize("nome", ["Mercearia B", "Lanchonete Modelo"])
@pytest.mark.parametrize("semeado", [False, True])
async def test_com_outra_loja_no_banco_o_comando_se_recusa_e_nao_grava_nada(client, nome, semeado):
    # Vale para o banco que já tinha uma loja, mesmo com o nome igual, e para o de exemplo que ganhou outra depois.
    if semeado:
        semear()
    await criar_acesso(nome)
    antes = await tudo()

    rodada = semear()

    assert rodada.returncode != 0 and "outra loja" in rodada.stderr and "Traceback" not in rodada.stderr
    assert rodada.stdout == "" and await tudo() == antes


async def test_loja_sem_nenhum_usuario_tambem_e_outra_loja(client):
    async with app_database.async_session_maker() as session:
        session.add(Store(nome="Vazia"))
        await session.commit()

    assert "outra loja" in semear().stderr and list(await tudo()) == ["lojas"]


@pytest.mark.parametrize(("tabela", "ultima"), [("usuarios", 2), ("produtos", 9), ("movimentos_de_estoque", 2), ("enderecos", 2)])
async def test_uma_falha_no_meio_nao_deixa_nada_e_depois_o_comando_funciona(client, tabela, ultima):
    # O próprio banco recusa a linha seguinte: o comando já gravou uma parte e cai de verdade.
    await mandar(f"ALTER TABLE {tabela} ADD CONSTRAINT falha CHECK (id <= {ultima})")
    try:
        rodada = semear()
        # O erro não vira outro: a recusa do banco num produto não é culpa do código de barras.
        assert rodada.returncode != 0 and "Traceback" in rodada.stderr and "código de barras" not in rodada.stderr
        assert await tudo() == {}
    finally:
        await mandar(f"ALTER TABLE {tabela} DROP CONSTRAINT falha")
    assert semear().returncode == 0
    [loja] = [linha[0] for linha in (await tudo())["lojas"]]
    # A loja 1 chegou a ser gravada e foi desfeita: o número dela não volta. O cadastro sai inteiro, até o último passo.
    assert loja == 2 and len(await ver(client, await sessao(client), "clientes")) == 3
