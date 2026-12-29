"""O que o README e os manuais prometem existe: cada link, foto, comando e mensagem. E o repositório, que é público, não guarda caminho de máquina, segredo nem e-mail de ninguém.
Nada aqui usa a internet: um endereço de fora não é conferido."""
import json
import os
import re
import subprocess
from pathlib import Path
from urllib.parse import unquote

import pytest
import yaml

RAIZ = Path(__file__).parents[2]
README = RAIZ / "README.md"
TEXTOS = [README, *sorted((RAIZ / "docs").glob("*.md"))]
FOTOS, PESO_DA_FOTO = RAIZ / "docs" / "fotos", 250_000
CLONE = "pdv"  # a pasta que o `git clone` cria: os comandos entram nela
LICENCA = "O código está aqui para leitura. Para usar, fale comigo."

cada_texto = pytest.mark.parametrize("texto", TEXTOS, ids=lambda texto: texto.name)


def git(*partes: str) -> list[str]:
    return subprocess.run(["git", *partes], cwd=RAIZ, capture_output=True, text=True, check=True).stdout.splitlines()


if subprocess.run(["git", "rev-parse"], cwd=RAIZ, capture_output=True).returncode:
    pytest.skip("O projeto foi baixado sem o git, e só ele diz quais arquivos são do repositório", allow_module_level=True)

# Como o GitHub os vê: um arquivo que o .gitignore esconde, ou com outra letra maiúscula, existe aqui e não existe lá.
ARQUIVOS = set(git("-c", "core.quotePath=off", "ls-files", "--cached", "--others", "--exclude-standard"))
PASTAS = {str(pasta) for arquivo in ARQUIVOS for pasta in Path(arquivo).parents}


def existe(caminho: Path) -> bool:
    relativo = os.path.relpath(caminho, RAIZ)
    return relativo in ARQUIVOS or relativo in PASTAS


def ancoras(texto: Path) -> set[str]:
    """Os endereços que o GitHub dá aos títulos: minúsculas, sem pontuação e com traço no lugar do espaço."""
    titulos = re.findall(r"^#+ (.+)$", texto.read_text(), re.M)
    return {re.sub(r"[^\w\- ]", "", titulo.lower()).replace(" ", "-") for titulo in titulos}


def comandos(texto: Path) -> list[str]:
    """Os blocos de terminal, inteiros, e os trechos `assim` no meio das frases."""
    conteudo = texto.read_text()
    return re.findall(r"```bash\n(.*?)```", conteudo, re.S) + re.findall(r"`([^`\n]+)`", re.sub(r"```.*?```", "", conteudo, flags=re.S))


@cada_texto
def test_todo_link_e_toda_imagem_levam_a_um_arquivo_ou_a_um_titulo_que_existe(texto):
    alvos = [a or b for a, b in re.findall(r"\]\(([^)\s]+)\)|(?:src|href)=\"([^\"]+)\"", texto.read_text())]
    quebrados = []
    for alvo in (alvo for alvo in alvos if not alvo.startswith(("https://", "http://localhost", "http://127.0.0.1"))):
        caminho, _, titulo = unquote(alvo).partition("#")
        destino = texto.parent / caminho if caminho else texto
        if not existe(destino) or (titulo and titulo not in ancoras(destino)):
            quebrados.append(alvo)

    assert quebrados == []


def faltas(comando: str) -> set[str]:
    """O que este comando cita e não existe."""
    pacote = json.loads((RAIZ / "frontend/package.json").read_text())
    composes = [yaml.safe_load((RAIZ / nome).read_text())["services"] for nome in ("docker-compose.yml", "docker-compose.instalacao.yml")]
    servicos, conteineres = set().union(*composes), {servico.get("container_name") for servico in composes[0].values()}
    citados = {
        "script": {nome for nome in re.findall(r"(?<!\S)\./([\w/-]+\.sh)", comando) if not os.access(RAIZ / nome, os.X_OK)},
        "pasta": {pasta for pasta in re.findall(r"\bcd ([\w/.-]+)", comando) if pasta != CLONE and not existe(RAIZ / pasta)},
        "módulo": {nome for nome in re.findall(r"python -m scripts\.(\w+)", comando) if not existe(RAIZ / f"backend/scripts/{nome}.py")},
        "opção": {opcao for nome, opcao in re.findall(r"scripts\.(\w+) (--[\w-]+)", comando) if f'"{opcao}"' not in (RAIZ / f"backend/scripts/{nome}.py").read_text()},
        "npm": set(re.findall(r"\bnpm run ([\w:-]+)", comando) + re.findall(r"\bnpm (test)\b", comando)) - set(pacote["scripts"]),
        "npx": {nome for nome in re.findall(r"\bnpx ([\w@/.-]+)", comando) if not any(nome in pacote_usado for pacote_usado in pacote["devDependencies"])},
        "serviço": {nome for nome in re.findall(r"\bdocker compose .*?\b(?:exec|logs --tail \d+|up -d --wait) ([a-z]+)", comando) if nome not in servicos},
        "contêiner": set(re.findall(r"\bdocker exec (?:-\w+ )*([\w-]+)", comando)) - conteineres,
        "arquivo, na pasta do cd": {nome for pasta, resto in re.findall(r"\bcd (\w+) &&(.*)", comando) for nome in re.findall(r"(?<=\s)[\w.-]+(?:/[\w.-]+)+\.\w+", resto) if not existe(RAIZ / pasta / nome)},
        # Um arquivo do projeto. O que o .gitignore esconde, como o backend/.env, é criado por quem segue os passos.
        "arquivo": {nome for nome in re.findall(r"(?<![\w/.-])((?:backend|frontend|docs|factory|orders|cards|instalacao)/[\w./-]*)", comando) if not existe(RAIZ / nome) and subprocess.run(["git", "check-ignore", "-q", nome], cwd=RAIZ).returncode},
    }
    return {f"{tipo}: {nome}" for tipo, nomes in citados.items() for nome in nomes}


@cada_texto
def test_todo_comando_cita_so_o_que_existe_e_o_terminal_o_entende(texto):
    assert {falta for comando in comandos(texto) for falta in faltas(comando)} == set()
    for bloco in re.findall(r"```bash\n(.*?)```", texto.read_text(), re.S):
        assert subprocess.run(["bash", "-n"], input=bloco, capture_output=True, text=True).stderr == "", bloco


@cada_texto
def test_a_mensagem_de_erro_que_o_texto_explica_e_a_que_o_programa_mostra(texto):
    """Nas tabelas, a primeira coluna entre aspas é o que aparece na tela. A porta e o nome do arquivo o script escreve por variável."""
    def igualar(frase: str) -> str:
        return re.sub(r"\$\w+|\b\d{4}\b|instalacao\.env", "…", frase).lower()

    programas = igualar("".join((RAIZ / nome).read_text() for nome in ARQUIVOS if nome.endswith(".sh") or nome.startswith("backend/scripts/")))
    explicadas = re.findall(r"^\| \"([^\"]+?)\.?\"", texto.read_text(), re.M)

    assert [frase for frase in explicadas if igualar(frase) not in programas] == []


def test_as_fotos_estao_todas_no_readme_e_nenhuma_pesa_demais():
    fotos = {foto.name: foto.read_bytes() for foto in FOTOS.glob("*")}
    nomes = sorted(fotos)

    assert nomes and nomes == sorted(set(re.findall(r"docs/fotos/([\w.-]+)", README.read_text())))
    assert [nome for nome, bytes_ in fotos.items() if len(bytes_) > PESO_DA_FOTO or bytes_[8:12] != b"WEBP"] == []


def test_o_readme_diz_a_licenca_e_nao_ha_arquivo_que_diga_outra():
    assert LICENCA in README.read_text()
    assert [nome for nome in ARQUIVOS if re.match(r"(?i)(licen[sc]e|copying)", nome)] == []


# O usuário `dev` é o dos exemplos.
CAMINHO_DE_MAQUINA = r"/(?:home|Users|run/media)/(?!dev/)[\w.-]+"
# Só a partir do começo da palavra: sem isto, um arquivo com uma linha enorme, como uma imagem escrita em letras, levaria minutos.
EMAIL_PESSOAL = r"(?<![\w.+'-])[\w.+'-]{1,64}@(?:gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|proton|protonmail|uol|bol|terra|ig)\.com?(?:\.br)?\b"
SEGREDOS = (
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----", r"\b(?:ghp|gho|ghs|github_pat|glpat|xox[abp])[_-]\w{16,}", r"\bsk-[\w-]{20,}", r"\bAKIA[0-9A-Z]{16}\b", r"\bAIza[\w-]{35}", r"\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.",
    r"(?i:senha|segredo|secret|password|token)\w*[\"']?\s*[:=]\s*[\"']?(?=[\w+/-]*\d)(?=[\w+/-]*[a-z])[\w+/-]{24,}",
)
SO_DE_QUEM_INSTALA = r"(^|/)(\.env|instalacao\.env.*|id_(rsa|ed25519).*|.*\.(dump|pem|key|p12|pfx|log))$"


def test_o_repositorio_nao_guarda_caminho_de_maquina_segredo_nem_email_de_ninguem():
    # Quem gravou uma mudança tem o e-mail no histórico do git, que não conta. Nos arquivos, não pode estar.
    autores = {re.escape(email) for email in git("log", "--format=%ae%n%ce") if "noreply" not in email}
    proibido = re.compile("|".join((CAMINHO_DE_MAQUINA, EMAIL_PESSOAL, *autores, *SEGREDOS)))
    achados = [f"{nome}: {achado[0][:60]}" for nome in sorted(ARQUIVOS) if (RAIZ / nome).is_file() for achado in proibido.finditer((RAIZ / nome).read_text(errors="replace"))]

    assert achados == []
    assert [nome for nome in ARQUIVOS if re.search(SO_DE_QUEM_INSTALA, nome)] == []
