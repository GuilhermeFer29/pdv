"""O sistema instalado numa loja: a API que entrega o site, o comando que cria a loja, o aviso de backup e os scripts de instalar, copiar e restaurar.
Os scripts rodam de verdade, com um `docker` e um `pg_dump` de mentira no lugar dos programas. A instalação inteira se prova à mão, como diz o cartão."""
import os
import secrets
import shutil
import signal
import stat
import subprocess
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path

import pytest
import yaml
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


# --- O banco instalado ---


def test_o_banco_da_loja_nao_escreve_no_registro_dele_o_telefone_que_veio_repetido():
    """Com o registro completo, cada recusa deixa lá uma linha como `DETAIL: Key (loja_id, telefone)=(1, 29900000001) already exists.`"""
    banco = yaml.safe_load((RAIZ / "docker-compose.instalacao.yml").read_text())["services"]["banco"]

    programa, *opcoes = banco.get("command", [""])
    assert programa == "postgres" and ("-c", "log_error_verbosity=terse") in zip(opcoes, opcoes[1:])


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


def viver(oficina: Path, *horas: str, pg_dump: str = 'echo dados > "$arquivo"') -> subprocess.CompletedProcess[str]:
    """Liga o serviço de backup num relógio de mentira: cada espera dele passa para a hora seguinte, e a última o desliga."""
    (oficina / "relogio").write_text("".join(f"{hora}\n" for hora in horas))
    fingir(oficina, "date", 'exec /usr/bin/date -d "$(head -1 "$HOME/relogio")" "$@"')
    fingir(oficina, "sleep", 'sed -i 1d "$HOME/relogio"; [ -s "$HOME/relogio" ] || kill $PPID')
    fingir(oficina, "pg_isready")
    fingir(oficina, "pg_restore")
    fingir(oficina, "pg_dump", pg_dump)
    return rodar(oficina, "instalacao/copiar.sh", "todo-dia")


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


@pytest.mark.parametrize(("primeira", "passadas", "minutos"), [
    (datetime(2026, 11, 29), 0, ["2019-01-01 08:00", "2019-01-01 08:01", "2019-01-01 08:02"]),  # o relógio atrasou anos: todas as outras parecem do futuro
    (datetime(2026, 12, 20), 20, ["2026-12-19 02:00", "2026-12-19 02:01"]),  # atrasou algumas semanas
    (datetime(2030, 1, 1), 0, ["2026-12-29 08:00", "2026-12-29 08:01"]),  # esteve adiantado e foi acertado
    (datetime(2030, 1, 1), 32, ["2026-12-29 08:00"]),
])
def test_com_o_relogio_errado_a_copia_nova_fica_e_a_de_data_futura_nao_ocupa_vaga_nem_e_apagada(oficina, primeira, passadas, minutos):
    agora = datetime.fromisoformat(minutos[0])
    do_futuro = [f"pdv-{primeira + timedelta(days=dia):%Y-%m-%d}-030000.dump" for dia in range(30)]
    antigas = [f"pdv-{agora - timedelta(days=dia):%Y-%m-%d}-030000.dump" for dia in range(passadas, 0, -1)]
    for nome in {*do_futuro, *antigas}:
        (oficina / "backups" / nome).touch()

    rodada = viver(oficina, *minutos)

    nova = f"pdv-{agora:%Y-%m-%d-%H%M%S}.dump"
    assert chamadas(oficina, "pg_dump ") == ["pg_dump "] and rodada.stdout.count("Cópia feita") == 1
    # Sobram a nova, as 29 passadas mais novas e todas as do futuro, que o serviço conta que estão lá.
    assert copias(oficina) == sorted({nova, *antigas[-29:], *do_futuro}) and "data no futuro" in rodada.stdout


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
  *" ps "*) echo "${SAUDE-healthy}" ;;
  *"RENAME TO"*) touch "$HOME/trocado" ;;
  *pg_database*) [ -e "$HOME/trocado" ] && echo 1 || echo 0 ;;
  *scripts.criar_loja*) touch "$HOME/loja" ;;
  *"pg_restore --list"*) cat ;;
  *"backup agora"*) echo "Cópia feita: pdv-2026-12-29-${HORA_DA_COPIA-100000}.dump" ;;
esac"""
# O serviço de backup é sempre criado de novo: o `copiar.sh` é um arquivo solto, e o contêiner antigo ficaria com o antigo.
PASSOS = ("build", "backup agora", "180 sistema", "criar_loja", "--force-recreate backup")


@pytest.fixture
def instalada(oficina):
    fingir(oficina, "docker", DOCKER)
    rodada = rodar(oficina, "instalar.sh", entrada="s\n", PORTA="18099")
    assert rodada.returncode == 0 and "http://localhost:18099" in rodada.stdout, rodada.stderr
    # O serviço de backup liga antes das perguntas: a loja criada mais tarde também tem cópia. E sai uma logo depois da loja, para já ter o que guardar.
    assert chamadas(oficina, *PASSOS) == ["build", "180 sistema", "--force-recreate backup", "criar_loja", "backup agora"]
    segredos = [linha.split("=")[1] for linha in (oficina / "instalacao.env").read_text().splitlines() if linha.startswith(("SENHA_", "SEGREDO_"))]
    assert len(set(segredos)) == 2 and min(map(len, segredos)) == 64 and not any(segredo in rodada.stdout + rodada.stderr for segredo in segredos)
    return oficina


def test_instalar_de_novo_faz_a_copia_antes_de_mudar_as_tabelas_e_nao_troca_nem_mostra_os_segredos(instalada):
    config = instalada / "instalacao.env"
    antes = config.read_text()
    assert stat.S_IMODE(config.stat().st_mode) == 0o600

    rodada = rodar(instalada, "instalar.sh", PORTA="19000")

    assert rodada.returncode == 0 and config.read_text() == antes and "http://localhost:18099" in rodada.stdout
    assert chamadas(instalada, *PASSOS) == ["build", "backup agora", "180 sistema", "--force-recreate backup"]
    # A porta de agora não vale: o Compose daria razão a ela, e não à do arquivo.
    assert not [linha for linha in (instalada / "chamadas").read_text().splitlines() if "--env-file" in linha and "porta=19000" in linha]
    assert not any(linha.split("=")[1] in rodada.stdout + rodada.stderr for linha in antes.splitlines() if linha.startswith(("SENHA_", "SEGREDO_")))


def test_sem_o_backup_a_atualizacao_para_e_sem_o_arquivo_da_senha_nao_se_inventa_outra(instalada):
    assert rodar(instalada, "instalar.sh", FALHA="backup agora").returncode != 0 and chamadas(instalada, "180 sistema") == []
    (instalada / "instalacao.env").rename(instalada / "guardado")

    rodada = rodar(instalada, "instalar.sh")

    assert rodada.returncode != 0 and "instalacao.env" in rodada.stderr and not list(instalada.glob("instalacao.env*"))


def test_a_atualizacao_que_nao_sobe_diz_o_nome_da_copia_de_antes_dela_mesmo_se_a_pessoa_insistir(instalada):
    def atualizar(hora: str, **ambiente: str) -> subprocess.CompletedProcess[str]:
        return rodar(instalada, "instalar.sh", HORA_DA_COPIA=hora, **ambiente)

    primeira, insistencia = atualizar("110000", FALHA="180 sistema"), atualizar("120000", FALHA="180 sistema", SAUDE="starting")

    # A segunda cópia já tem as tabelas da versão nova, e a anterior não a abriria.
    for rodada in (primeira, insistencia):
        assert rodada.returncode != 0 and "versão anterior" in rodada.stderr and "./restaurar.sh ./backups/pdv-2026-12-29-110000.dump" in rodada.stderr
    # O nome guardado pode ser de outra falha, meses atrás, se o sistema voltou por outro caminho: a data e a condição ficam à vista.
    assert "29/12/2026 às 11:00" in insistencia.stderr and "velho demais" in insistencia.stderr and "velho demais" not in primeira.stderr
    # Voltou a funcionar, sozinho ou por um dos dois comandos: a falha seguinte é outra história, com outra cópia.
    assert "130000" in atualizar("130000", FALHA="180 sistema").stderr
    assert restaurar(instalada).returncode == 0 and "140000" in atualizar("140000", FALHA="180 sistema", SAUDE="").stderr
    assert atualizar("150000", SAUDE="").returncode == 0 and "160000" in atualizar("160000", FALHA="180 sistema", SAUDE="").stderr


@pytest.mark.parametrize(("pasta", "serve"), [("backups", False), ("~/backups", False), ("./outra", True), ("{oficina}/outra", True)])
def test_a_pasta_de_backup_e_um_caminho_e_nao_um_nome_solto_que_o_compose_leria_como_volume(instalada, pasta, serve):
    config = instalada / "instalacao.env"
    config.write_text(config.read_text().replace("PASTA_DE_BACKUP=./backups", f"PASTA_DE_BACKUP={pasta.format(oficina=instalada)}"))

    rodada = rodar(instalada, "instalar.sh")

    assert (rodada.returncode == 0) is serve and (serve or ("PASTA_DE_BACKUP" in rodada.stderr and chamadas(instalada, *PASSOS) == []))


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


def test_se_o_banco_nao_responde_na_hora_da_troca_o_comando_diz_que_nao_sabe_e_o_que_conferir(instalada):
    fingir(instalada, "docker", f'[[ "$*" != *"{TROCA}"* && "$*" != *pg_database* ]] || exit 1\n{DOCKER}')

    rodada = restaurar(instalada)

    assert rodada.returncode != 0 and "não respondeu" in rodada.stderr and "./restaurar.sh ./backups/pdv-2026-12-29-100000.dump" in rodada.stderr
    assert "já estão valendo" not in rodada.stderr and "nada mudou" not in rodada.stderr and chamadas(instalada, *ETAPAS)[-1] == "up -d sistema backup"


def test_sem_poder_escrever_no_registro_o_sistema_e_ligado_do_mesmo_jeito(instalada):
    # Uma pasta com esse nome falha para qualquer usuário; na loja, é o arquivo que um `sudo` deixou.
    (instalada / "restaurar.log").mkdir()

    rodada = restaurar(instalada, FALHA="createdb")

    assert "O sistema foi ligado" in rodada.stderr and chamadas(instalada, *ETAPAS)[-1] == "up -d sistema backup"


def test_se_o_sistema_nao_sobe_com_os_dados_restaurados_o_comando_diz_como_voltar(instalada):
    rodada = restaurar(instalada, FALHA="180 sistema backup")

    assert rodada.returncode != 0 and "./restaurar.sh ./backups/pdv-2026-12-29-100000.dump" in rodada.stderr


@pytest.mark.parametrize("caso", [{"palavra": "sim"}, {"palavra": ""}, {"conteudo": "TABLE DATA public planilha"}, {"FALHA": "pg_restore --list"}, {"FALHA": "pg_restore --file"}])
def test_sem_a_palavra_ou_com_um_arquivo_que_nao_serve_o_sistema_nem_e_desligado(instalada, caso):
    rodada = restaurar(instalada, **caso)

    assert rodada.returncode != 0 and "Nada mudou" in rodada.stderr and chamadas(instalada, *ETAPAS) == []


def test_restaurar_monta_antes_a_versao_que_esta_na_pasta(instalada):
    # Quem volta de uma atualização trocou os arquivos, mas a imagem montada ainda é a da versão nova: ela refaria a mudança que não deu certo.
    assert restaurar(instalada).returncode == 0 and chamadas(instalada, "build", "stop") == ["build", "stop"]
    # Sem internet pode não dar para montar, e o computador novo de quem perdeu tudo não pode parar por isso.
    sem_montar = restaurar(instalada, FALHA="build")
    assert sem_montar.returncode == 0 and "montar" in sem_montar.stderr


def test_um_backup_de_versao_mais_nova_e_recusado_com_uma_frase(instalada):
    assert "versão mais nova" in restaurar(instalada, FALHA="alembic").stderr


def cortar(oficina: Path, onde: str, sinal: signal.Signals, mandar=os.killpg) -> str:
    """Restaura num terminal e, quando chega em `onde`, manda o sinal a tudo o que roda nele, ou só ao comando, com `os.kill`. Manda outro enquanto o sistema é religado. Devolve o que ficou escrito no arquivo."""
    for nome in ("aqui", "religando", "religou"):
        (oficina / nome).unlink(missing_ok=True)
    fingir(oficina, "docker", f"""if [[ "$*" == *"{onde}"* ]]; then touch "$HOME/aqui"; sleep 1; fi
if [[ "$*" == *"up -d sistema backup"* ]]; then
  echo ligando >&2
  # Como o docker de verdade, volta a obedecer a um sinal que mandaram ignorar.
  "{sys.executable}" -c "import signal, time; [signal.signal(numero, signal.SIG_DFL) for numero in (1, 2, 15)]; open('religando', 'w'); time.sleep(0.5)" || exit 1
  touch "$HOME/religou"
fi
{DOCKER}""")
    (oficina / "b.dump").write_text("TABLE DATA public lojas pdv")
    (oficina / "chamadas").write_text("")
    tela, terminal = os.openpty()
    ambiente = {"HOME": str(oficina), "PATH": f"{oficina}/programas:{os.environ['PATH']}"}
    # O INT volta ao normal porque quem roda os testes em segundo plano o ignora, e o comando herdaria isso.
    comando = subprocess.Popen(["bash", str(oficina / "restaurar.sh"), "b.dump"], cwd=oficina, env=ambiente, stdin=subprocess.PIPE, stdout=terminal, stderr=terminal, start_new_session=True, preexec_fn=lambda: signal.signal(signal.SIGINT, signal.SIG_DFL))
    os.close(terminal)
    comando.stdin.write(b"RESTAURAR\n")
    comando.stdin.close()

    def esperar(nome: str) -> bool:
        limite = time.monotonic() + 10
        while not (oficina / nome).exists() and comando.poll() is None and time.monotonic() < limite:
            time.sleep(0.02)
        return (oficina / nome).exists()

    assert esperar("aqui")
    # Daqui em diante não há mais tela: escrever nela dá erro.
    os.close(tela)
    mandar(comando.pid, sinal)
    if sinal is not signal.SIGKILL and esperar("religando"):
        mandar(comando.pid, sinal)
    assert comando.wait(timeout=20) != 0
    registro = oficina / "restaurar.log"
    return registro.read_text() if registro.exists() else ""


@pytest.mark.parametrize("sinal", [signal.SIGHUP, signal.SIGINT, signal.SIGTERM])
@pytest.mark.parametrize(("onde", "frase"), [("stop", "nada mudou"), ("backup agora", "nada mudou"), ("--no-owner", "nada mudou"), ("alembic", "nada mudou"), ("180 sistema backup", "./restaurar.sh ./backups/pdv-2026-12-29-100000.dump")])
def test_a_restauracao_cortada_liga_a_loja_de_novo_mesmo_sem_terminal_e_com_outro_corte(instalada, onde, frase, sinal):
    registro = cortar(instalada, onde, sinal)

    assert (instalada / "religou").exists() and chamadas(instalada, *ETAPAS)[-1] == "up -d sistema backup"
    assert frase in registro and "O sistema foi ligado" in registro


def test_um_sinal_so_para_o_comando_espera_a_troca_dos_bancos_acabar_para_dizer_o_que_aconteceu(instalada):
    assert "já estão valendo" in cortar(instalada, TROCA, signal.SIGTERM, os.kill) and (instalada / "religou").exists()


def test_depois_de_faltar_luz_no_meio_da_restauracao_o_instalar_liga_tudo_com_os_dados_que_estavam_valendo(instalada):
    cortar(instalada, "alembic", signal.SIGKILL)
    assert not (instalada / "religou").exists() and chamadas(instalada, TROCA) == []
    fingir(instalada, "docker", DOCKER)

    assert rodar(instalada, "instalar.sh", SAUDE="").returncode == 0
    assert chamadas(instalada, *PASSOS, "RENAME") == ["build", "backup agora", "180 sistema", "--force-recreate backup"]
