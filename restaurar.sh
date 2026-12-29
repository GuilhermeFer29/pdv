#!/usr/bin/env bash
# Volta o sistema para o que ele era num backup. Os dados de agora são guardados antes. O manual é o docs/instalar.md.
# Uso: ./restaurar.sh backups/pdv-2026-12-29-030000.dump
set -euo pipefail
CONFIG=instalacao.env
PALAVRA=RESTAURAR

parar() { printf '\n%s\n' "$1" >&2; exit 1; }
dc() { docker compose --env-file "$CONFIG" -f docker-compose.instalacao.yml "$@"; }
no_banco() { dc exec -T banco "$@"; }

[ $# -eq 1 ] || parar "Diga qual backup, assim: ./restaurar.sh backups/pdv-2026-12-29-030000.dump"
[ -f "$1" ] && [ -r "$1" ] || parar "Não achei o arquivo $1, ou ele não é seu para ler."
arquivo="$(realpath -- "$1")"
cd "$(dirname "${BASH_SOURCE[0]}")"
[ -f "$CONFIG" ] || parar "O sistema ainda não está instalado nesta pasta. Rode primeiro: ./instalar.sh"
# Vale só o que está no arquivo, como no instalar.sh.
unset COMPOSE_PROJECT_NAME PORTA ENDERECO PASTA_DE_BACKUP USUARIO SENHA_DO_BANCO SEGREDO_DAS_SESSOES NOME_DO_BANCO

dc up -d --wait banco
echo "Conferindo o arquivo..."
# Lê o arquivo inteiro: um que foi copiado pela metade falha aqui, antes de qualquer mudança.
conteudo="$(no_banco pg_restore --list < "$arquivo")" && no_banco pg_restore --file=/dev/null < "$arquivo" || parar "Este arquivo está estragado ou não é um backup. Nada mudou. Tente com outro."
[[ $conteudo == *"TABLE DATA public lojas "* ]] || parar "Este arquivo é de outro programa, e não do PDV. Nada mudou."

cat << FIM

Você vai restaurar: $arquivo
  - O sistema fica desligado por alguns minutos. Ninguém pode estar vendendo.
  - Tudo volta a ser como era nesse backup: vendas, caixa, estoque, clientes, preços, pessoas e senhas.
  - O que foi registrado depois dele sai do sistema. Antes, faço um backup de como está agora.
FIM
read -rp "Para continuar, escreva $PALAVRA e aperte Enter: " resposta || resposta=
[ "$resposta" = "$PALAVRA" ] || parar "Nada mudou."

momento="$(date +%Y%m%d_%H%M%S)"
novo="pdv_novo_$momento" antigo="pdv_antes_$momento" copia="" trocou=nao
terminar() {
  local resultado=$?
  [ $resultado -ne 0 ] || return 0
  if [ $trocou = sim ]; then
    printf '\nOs dados foram trocados, mas o sistema não subiu. Para voltar ao que era antes: ./restaurar.sh %s\n' "$copia" >&2
  else
    printf '\nNão deu certo, e nada mudou: os dados de antes continuam valendo. O motivo está nas linhas acima. Ligando o sistema de novo...\n' >&2
    dc up -d sistema backup < /dev/null || echo "O sistema não ligou. Rode: ./instalar.sh" >&2
  fi
}
trap terminar EXIT

dc stop sistema backup
copia="$(dc run --rm --no-deps backup agora < /dev/null)"
echo "$copia"
copia="$(sed -n 's/^PASTA_DE_BACKUP=//p' "$CONFIG")/${copia##*: }"
# Num banco novo, ao lado do que está valendo, que só sai do lugar se tudo der certo.
no_banco createdb -U pdv "$novo" < /dev/null
no_banco pg_restore -U pdv -d "$novo" --no-owner --single-transaction < "$arquivo"
# Um backup antigo ganha as tabelas desta versão. O de uma versão mais nova que esta falha aqui.
NOME_DO_BANCO="$novo" dc run --rm --no-deps -T sistema python -m alembic upgrade head < /dev/null
# Os dois nomes trocam juntos, ou nenhum. O banco antigo não é apagado.
no_banco psql -U pdv -d postgres -q -v ON_ERROR_STOP=1 --single-transaction -c "ALTER DATABASE pdv RENAME TO $antigo" -c "ALTER DATABASE $novo RENAME TO pdv" < /dev/null
trocou=sim
dc up -d --wait --wait-timeout 180 sistema backup
printf '\nPronto. O sistema voltou a ser como era nesse backup, e já está no ar.\nSe não era este: ./restaurar.sh %s\n' "$copia"
