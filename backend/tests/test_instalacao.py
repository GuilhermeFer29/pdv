"""O sistema instalado numa loja: a API que entrega o site, o comando que cria a loja, o aviso de backup e os scripts de instalar, copiar e restaurar.
Os scripts rodam de verdade, com um `docker` e um `pg_dump` de mentira no lugar dos programas. A instalação inteira se prova à mão, como diz o cartão."""
import os
import secrets
import shutil
import stat
import subprocess
import sys
from datetime import datetime, timedelta
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from app.config import get_settings
from app.main import create_app
from app.models import Perfil, Store, User
from app.services.pedidos import BRASILIA
from tests.ajudas import criar_acesso, guardado

BACKEND = Path(__file__).parents[1]
RAIZ = BACKEND.parent
PAGINA, HTML = "<title>PDV</title>", {"Accept": "text/html"}
# Sorteada a cada rodada: achá-la na tela é prova de que o comando a mostrou.
SENHA = secrets.token_urlsafe(9)


@pytest.fixture
def configurar(monkeypatch):
    """Troca a configuração da API durante um teste."""
    def trocar(**campos: Path) -> None:
        for campo, valor in campos.items():
            monkeypatch.setenv(campo.upper(), str(valor))
        get_settings.cache_clear()

    yield trocar
    monkeypatch.undo()
    get_settings.cache_clear()


# --- O site, entregue pela API ---


@pytest.fixture
async def site(client, tmp_path, configurar):
    pasta = tmp_path / "site"
    (pasta / "assets").mkdir(parents=True)
    (pasta / "index.html").write_text(PAGINA)
    (pasta / "favicon.svg").write_text("<svg/>")
    (pasta / "assets" / "index-Ab12.js").write_text("vender()")
    (tmp_path / "segredo.txt").write_text("fora do site")
    configurar(pasta_do_site=pasta)
    async with AsyncClient(transport=ASGITransport(app=create_app()), base_url="http://teste") as http:
        yield http


@pytest.mark.parametrize("endereco", ["/", "/venda", "/entrar?voltar=/fila", "/apis", "/index.html"])
async def test_todo_endereco_de_tela_abre_a_pagina_que_o_navegador_confere_a_cada_vez(site, endereco):
    resposta = await site.get(endereco, headers=HTML)

    assert (resposta.status_code, resposta.text, resposta.headers["cache-control"]) == (200, PAGINA, "no-cache")


@pytest.mark.parametrize("chamada", ["GET /api/nada", "GET /api", "GET /api/", "GET /api/produtos/1/nada", "POST /api/nada", "GET /api/entrar", "DELETE /api/loja", "GET /api/loja"])
async def test_o_erro_da_api_continua_o_mesmo_com_o_site_montado_e_nunca_vira_a_pagina(site, client, chamada):
    com_site, sem_site = [await http.request(*chamada.split(), headers=HTML) for http in (site, client)]

    assert com_site.status_code in (401, 404, 405) and "detail" in com_site.json()
    assert (com_site.status_code, com_site.json()) == (sem_site.status_code, sem_site.json())


@pytest.mark.parametrize("endereco", ["/docs", "/redoc", "/openapi.json"])
async def test_a_instalacao_nao_mostra_a_ninguem_a_lista_das_rotas_que_ajuda_a_desenvolver(site, client, endereco):
    instalada, em_desenvolvimento = [await http.get(endereco) for http in (site, client)]

    assert em_desenvolvimento.status_code == 200 and "openapi" in em_desenvolvimento.text
    assert "openapi" not in instalada.text


async def test_so_o_arquivo_de_nome_sorteado_fica_guardado_no_navegador(site):
    guardado_por_um_ano, conferido = await site.get("/assets/index-Ab12.js"), await site.get("/favicon.svg")

    assert guardado_por_um_ano.text == "vender()" and "immutable" in guardado_por_um_ano.headers["cache-control"]
    assert conferido.status_code == 200 and conferido.headers["cache-control"] == "no-cache"
    # O de uma versão antiga não existe mais: nem a página no lugar dele, nem o "não existe" guardado.
    for cabecalho in (HTML, {}):
        antigo = await site.get("/assets/index-Velho.js", headers=cabecalho)
        assert antigo.status_code == 404 and "cache-control" not in antigo.headers


@pytest.mark.parametrize("endereco", ["/../segredo.txt", "/%2e%2e/segredo.txt", "/assets/..%2f..%2fsegredo.txt"])
async def test_nada_de_fora_da_pasta_do_site_e_entregue(site, endereco):
    assert "fora do site" not in (await site.get(endereco)).text


async def test_sem_o_site_montado_a_api_responde_como_antes_e_uma_pasta_sem_a_pagina_nao_sobe(client, tmp_path, configurar):
    assert (await client.get("/venda", headers=HTML)).json() == {"detail": "Not Found"}
    configurar(pasta_do_site=tmp_path)
    with pytest.raises(RuntimeError):
        create_app()


# --- O aviso de backup ---


def nome_da_copia(horas_atras: float) -> str:
    return f"pdv-{datetime.now(BRASILIA) - timedelta(hours=horas_atras):%Y-%m-%d-%H%M%S}.dump"


@pytest.mark.parametrize(("horas", "atrasado"), [((1, 30), False), ((47.9, 90), False), ((48.1, 90), True), ((), True)])
async def test_o_dono_ve_quando_foi_a_ultima_copia_e_o_aviso_depois_de_dois_dias(client, dono, tmp_path, configurar, horas, atrasado):
    copias = [nome_da_copia(cada) for cada in horas]
    # Nada disto é uma cópia pronta: a que está sendo feita, a de outra pessoa, a de um dia que não existe e a de um relógio adiantado.
    for nome in [*copias, f"{nome_da_copia(0)}.parcial", "pdv-antigo.dump", "pdv-2026-02-31-030000.dump", nome_da_copia(-5)]:
        (tmp_path / nome).touch()
    configurar(pasta_de_backup=tmp_path)

    resposta = (await client.get("/api/loja/backup", headers=dono.cabecalho)).json()

    assert resposta["atrasado"] is atrasado
    ultima = resposta["ultima"] and f"pdv-{datetime.fromisoformat(resposta['ultima']).astimezone(BRASILIA):%Y-%m-%d-%H%M%S}.dump"
    assert ultima == (copias[0] if copias else None)


async def test_sem_pasta_configurada_nao_ha_o_que_dizer_e_a_pasta_que_sumiu_vira_aviso(client, dono, tmp_path, configurar):
    sem_pasta = await client.get("/api/loja/backup", headers=dono.cabecalho)
    assert (sem_pasta.status_code, sem_pasta.json()) == (200, None)
    configurar(pasta_de_backup=tmp_path / "sumiu")
    assert (await client.get("/api/loja/backup", headers=dono.cabecalho)).json() == {"ultima": None, "atrasado": True}


async def test_so_o_dono_ve_o_backup(client, dono):
    for perfil in (Perfil.ATENDENTE, Perfil.COZINHA):
        quem = await criar_acesso("Lanchonete A", perfil, dono.loja_id)
        assert (await client.get("/api/loja/backup", headers=quem.cabecalho)).status_code == 403
    assert (await client.get("/api/loja/backup")).status_code == 401


# --- O comando que cria a loja ---


def criar_loja(*respostas: str, argumentos: tuple[str, ...] = ()) -> subprocess.CompletedProcess[str]:
    rodada = subprocess.run([sys.executable, "-m", "scripts.criar_loja", *argumentos], cwd=BACKEND, input="".join(f"{resposta}\n" for resposta in respostas), capture_output=True, text=True)
    assert SENHA not in rodada.stdout + rodada.stderr and "Traceback" not in rodada.stderr
    return rodada


async def test_cria_a_loja_e_o_dono_que_entra_com_a_senha_escolhida(client):
    rodada = criar_loja(" Lanches do Davi ", "Davi Reis", "Davi@Lanches.example", SENHA, SENHA)

    assert rodada.returncode == 0 and "davi@lanches.example" in rodada.stdout, rodada.stderr
    entrada = (await client.post("/api/entrar", json={"email": "davi@lanches.example", "senha": SENHA})).json()
    assert (entrada["perfil"], entrada["loja"], entrada["nome"]) == ("dono", "Lanches do Davi", "Davi Reis")
    # Na internet, um sistema só atende várias lojas.
    assert criar_loja("Outra", "Bia", "bia@outra.example", SENHA, SENHA).returncode == 0
    assert [(usuario["loja_id"], usuario["perfil"]) for usuario in await guardado(User)] == [(1, "dono"), (2, "dono")]


async def test_pergunta_de_novo_o_que_veio_errado_e_sem_todas_as_respostas_nao_grava_nada(client):
    respostas = ["", "Lanches", "D", "Davi", "davi@", "davi@lanches.example", "curta-7", SENHA, "outra-senha", SENHA]

    incompleta = criar_loja(*respostas)

    assert incompleta.returncode != 0 and await guardado(Store) == []
    # A senha recusada também não aparece.
    assert "de 8 a 128" in incompleta.stdout and "curta-7" not in incompleta.stdout + incompleta.stderr
    assert criar_loja(*respostas, SENHA).returncode == 0 and [loja["nome"] for loja in await guardado(Store)] == ["Lanches"]


@pytest.mark.parametrize(("argumentos", "frase"), [((), "Já existe um usuário com esse e-mail"), ((SENHA,), "histórico")])
async def test_email_que_ja_entra_no_sistema_ou_senha_junto_do_comando_e_recusado_e_nada_fica_pela_metade(client, dono, argumentos, frase):
    rodada = criar_loja("Outra", "Davi", dono.email.upper(), SENHA, SENHA, argumentos=argumentos)

    assert rodada.returncode != 0 and frase in rodada.stderr
    assert (len(await guardado(Store)), len(await guardado(User))) == (1, 1)


# --- Os scripts, com programas de mentira ---


@pytest.fixture
def oficina(tmp_path):
    """Uma pasta só com os scripts, e outra, primeira no PATH, para os programas de mentira."""
    for pasta in ("programas", "backups", "instalacao"):
        (tmp_path / pasta).mkdir()
    for script in ("instalar.sh", "restaurar.sh", "docker-compose.instalacao.yml", "instalacao/copiar.sh"):
        shutil.copy(RAIZ / script, tmp_path / script)
    return tmp_path


def fingir(oficina: Path, programa: str, corpo: str = "") -> None:
    """Troca um programa por este corpo. Ele anota cada chamada, e `$arquivo` é o que vier em `--file`."""
    alvo = oficina / "programas" / programa
    alvo.write_text(f"""#!/usr/bin/env bash
echo "{programa} $* porta=${{PORTA-}}" >> "$HOME/chamadas"
arquivo="$(printf '%s\\n' "$@" | sed -n 's/^--file=//p')"
{corpo}
""")
    alvo.chmod(0o755)


def rodar(oficina: Path, script: str, *argumentos: str, entrada: str = "", **ambiente: str) -> subprocess.CompletedProcess[str]:
    limpo = {"HOME": str(oficina), "PATH": f"{oficina}/programas:{os.environ['PATH']}", "PASTA": f"{oficina}/backups", **ambiente}
    (oficina / "chamadas").write_text("")
    return subprocess.run(["bash", str(oficina / script), *argumentos], cwd=oficina, env=limpo, input=entrada, capture_output=True, text=True, timeout=30)


def chamadas(oficina: Path, *partes: str) -> list[str]:
    """Qual destas partes estava em cada chamada, na ordem em que aconteceram."""
    return [parte for linha in (oficina / "chamadas").read_text().splitlines() for parte in partes if parte in linha]


def copias(oficina: Path) -> list[str]:
    return sorted(arquivo.name for arquivo in (oficina / "backups").iterdir())


def viver(oficina: Path, *horas: str, pg_dump: str = 'echo dados > "$arquivo"') -> None:
    """Liga o serviço de backup num relógio de mentira: cada espera dele passa para a hora seguinte, e a última o desliga."""
    (oficina / "relogio").write_text("".join(f"{hora}\n" for hora in horas))
    fingir(oficina, "date", 'exec /usr/bin/date -d "$(head -1 "$HOME/relogio")" "$@"')
    fingir(oficina, "sleep", 'sed -i 1d "$HOME/relogio"; [ -s "$HOME/relogio" ] || kill $PPID')
    fingir(oficina, "pg_isready")
    fingir(oficina, "pg_restore")
    fingir(oficina, "pg_dump", pg_dump)
    rodar(oficina, "instalacao/copiar.sh", "todo-dia")


def test_a_copia_de_hoje_sai_ao_ligar_se_falta_e_depois_uma_por_dia_as_tres_da_manha(oficina):
    viver(oficina, "2026-12-29 01:10", "2026-12-29 03:00", "2026-12-29 23:59", "2026-12-30 00:01", "2026-12-30 02:59", "2026-12-30 03:00", "2026-12-30 03:01")
    # Desligado de madrugada, e ligado de dia, duas vezes.
    for hora in ("08:00", "09:00"):
        viver(oficina, f"2026-12-31 {hora}")

    assert copias(oficina) == ["pdv-2026-12-29-011000.dump", "pdv-2026-12-30-030000.dump", "pdv-2026-12-31-080000.dump"]
    # Tem os dados de todos os clientes: só quem instalou lê.
    assert {stat.S_IMODE(arquivo.stat().st_mode) for arquivo in (oficina / "backups").iterdir()} == {0o600}


def test_guarda_as_trinta_mais_novas_e_so_apaga_o_que_ele_mesmo_fez(oficina):
    dias = [f"pdv-{datetime(2026, 11, 27) + timedelta(days=dia):%Y-%m-%d}-030000.dump" for dia in range(32)]
    de_outros = ["pdv-2020-01-01.dump", "contas.dump", "pdv-2020-01-01-030000.dump.zip", "pdv-2020-01-01-030000 (1).dump"]
    for nome in [*dias, *de_outros, "pdv-2026-12-20-030000.dump.parcial"]:
        (oficina / "backups" / nome).touch()

    viver(oficina, "2026-12-29 03:00")

    assert copias(oficina) == sorted([*dias[3:], "pdv-2026-12-29-030000.dump", *de_outros])
    # A cópia pedida antes de restaurar ou de atualizar não apaga nenhuma: podia ser a que vai ser restaurada.
    (oficina / "relogio").write_text("2026-12-29 10:00")
    assert rodar(oficina, "instalacao/copiar.sh", "agora").returncode == 0 and set(dias[3:]) < set(copias(oficina))


@pytest.mark.parametrize("quebra", ["pg_dump", "pg_restore"])
def test_a_copia_que_falha_ou_nao_passa_na_conferencia_nao_conta_e_e_tentada_de_novo(oficina, quebra):
    falha_uma_vez = '[ -e "$HOME/ja" ] || { echo metade > "$arquivo"; touch "$HOME/ja"; exit 1; }; echo dados > "$arquivo"'
    viver(oficina, "2026-12-29 01:00", "2026-12-29 01:05", pg_dump=falha_uma_vez)
    assert copias(oficina) == ["pdv-2026-12-29-010500.dump"]

    (oficina / "relogio").write_text("2026-12-29 08:00")
    fingir(oficina, quebra, 'exit 1')
    rodada = rodar(oficina, "instalacao/copiar.sh", "agora")

    assert rodada.returncode != 0 and "não foi feita" in rodada.stderr and copias(oficina) == ["pdv-2026-12-29-010500.dump"]


# O que o `docker` responde: o volume e as tabelas existem depois da primeira vez, e a loja depois de criada. `FALHA` é a parte da chamada que não dá certo.
DOCKER = """[ -z "${FALHA-}" ] || [[ "$*" != *"$FALHA"* ]] || exit 1
case "$*" in
  "volume inspect"*) [ -e "$HOME/instalado" ] ;;
  *"FROM lojas"*) [ -e "$HOME/loja" ] && echo 1 || echo 0 ;;
  *pg_tables*) [ -e "$HOME/instalado" ] && echo 12 || echo 0 ;;
  *"--wait-timeout 180 sistema"*) touch "$HOME/instalado" ;;
  *scripts.criar_loja*) touch "$HOME/loja" ;;
  *"pg_restore --list"*) cat ;;
  *"backup agora"*) echo "Cópia feita: pdv-2026-12-29-100000.dump" ;;
esac"""
PASSOS = ("build", "backup agora", "180 sistema", "criar_loja", "up -d backup")


@pytest.fixture
def instalada(oficina):
    fingir(oficina, "docker", DOCKER)
    rodada = rodar(oficina, "instalar.sh", entrada="s\n", PORTA="18099")
    assert rodada.returncode == 0 and "http://localhost:18099" in rodada.stdout, rodada.stderr
    # A primeira cópia vem depois da loja, para já ter o que guardar.
    assert chamadas(oficina, *PASSOS) == ["build", "180 sistema", "criar_loja", "backup agora", "up -d backup"]
    segredos = [linha.split("=")[1] for linha in (oficina / "instalacao.env").read_text().splitlines() if linha.startswith(("SENHA_", "SEGREDO_"))]
    assert len(set(segredos)) == 2 and min(map(len, segredos)) == 64 and not any(segredo in rodada.stdout + rodada.stderr for segredo in segredos)
    return oficina


def test_instalar_de_novo_faz_a_copia_antes_de_mudar_as_tabelas_e_nao_troca_nem_mostra_os_segredos(instalada):
    config = instalada / "instalacao.env"
    antes = config.read_text()
    assert stat.S_IMODE(config.stat().st_mode) == 0o600

    rodada = rodar(instalada, "instalar.sh", PORTA="19000")

    assert rodada.returncode == 0 and config.read_text() == antes and "http://localhost:18099" in rodada.stdout
    assert chamadas(instalada, *PASSOS) == ["build", "backup agora", "180 sistema", "up -d backup"]
    # A porta de agora não vale: o Compose daria razão a ela, e não à do arquivo.
    assert not [linha for linha in (instalada / "chamadas").read_text().splitlines() if "--env-file" in linha and "porta=19000" in linha]
    assert not any(linha.split("=")[1] in rodada.stdout + rodada.stderr for linha in antes.splitlines() if linha.startswith(("SENHA_", "SEGREDO_")))


def test_sem_o_backup_a_atualizacao_para_e_sem_o_arquivo_da_senha_nao_se_inventa_outra(instalada):
    assert rodar(instalada, "instalar.sh", FALHA="backup agora").returncode != 0 and chamadas(instalada, "180 sistema") == []
    (instalada / "instalacao.env").rename(instalada / "guardado")

    rodada = rodar(instalada, "instalar.sh")

    assert rodada.returncode != 0 and "instalacao.env" in rodada.stderr and not list(instalada.glob("instalacao.env*"))


TROCA = "ALTER DATABASE pdv RENAME"
ETAPAS = ("stop", "backup agora", "createdb", "alembic", TROCA, "up -d sistema backup", "180 sistema backup")


def restaurar(oficina: Path, palavra: str = "RESTAURAR", conteudo: str = "TABLE DATA public lojas pdv", **ambiente: str) -> subprocess.CompletedProcess[str]:
    (oficina / "backup de ontem.dump").write_text(conteudo)
    return rodar(oficina, "restaurar.sh", "backup de ontem.dump", entrada=f"{palavra}\n", **ambiente)


def test_restaurar_guarda_o_estado_de_agora_e_so_troca_os_bancos_depois_de_tudo_dar_certo(instalada):
    rodada = restaurar(instalada)

    assert rodada.returncode == 0 and "backups/pdv-2026-12-29-100000.dump" in rodada.stdout, rodada.stderr
    assert chamadas(instalada, *ETAPAS) == ["stop", "backup agora", "createdb", "alembic", TROCA, "180 sistema backup"]
    assert not chamadas(instalada, "DROP", "dropdb", "--clean")


@pytest.mark.parametrize("falha", ["backup agora", "createdb", "--no-owner", "alembic", TROCA])
def test_uma_falha_ao_restaurar_deixa_os_dados_de_antes_e_liga_o_sistema_de_novo(instalada, falha):
    rodada = restaurar(instalada, FALHA=falha)

    assert rodada.returncode != 0 and "nada mudou" in rodada.stderr
    assert chamadas(instalada, *ETAPAS)[-1] == "up -d sistema backup" and (falha == TROCA or not chamadas(instalada, TROCA))


def test_se_o_sistema_nao_sobe_com_os_dados_restaurados_o_comando_diz_como_voltar(instalada):
    rodada = restaurar(instalada, FALHA="180 sistema backup")

    assert rodada.returncode != 0 and "./restaurar.sh ./backups/pdv-2026-12-29-100000.dump" in rodada.stderr


@pytest.mark.parametrize("caso", [{"palavra": "sim"}, {"palavra": ""}, {"conteudo": "TABLE DATA public planilha"}, {"FALHA": "pg_restore --list"}, {"FALHA": "pg_restore --file"}])
def test_sem_a_palavra_ou_com_um_arquivo_que_nao_serve_o_sistema_nem_e_desligado(instalada, caso):
    rodada = restaurar(instalada, **caso)

    assert rodada.returncode != 0 and "Nada mudou" in rodada.stderr and chamadas(instalada, *ETAPAS) == []
