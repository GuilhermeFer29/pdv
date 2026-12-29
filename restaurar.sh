#!/usr/bin/env bash
# Volta o sistema para o que ele era num backup. Os dados de agora são guardados antes. O manual é o docs/instalar.md.
# Uso: ./restaurar.sh backups/pdv-2026-12-29-030000.dump
set -euo pipefail
CONFIG=instalacao.env
PALAVRA=RESTAURAR
REGISTRO=restaurar.log

parar() { printf '\n%s\n' "$1" >&2; exit 1; }
COMPOSE=(docker compose --env-file "$CONFIG" -f docker-compose.instalacao.yml)
dc() { "${COMPOSE[@]}" "$@"; }
no_banco() { dc exec -T banco "$@"; }

[ $# -eq 1 ] || parar "Diga qual backup, assim: ./restaurar.sh backups/pdv-2026-12-29-030000.dump"
[ -f "$1" ] && [ -r "$1" ] || parar "Não achei o arquivo $1, ou ele não é seu para ler."
arquivo="$(realpath -- "$1")"
cd "$(dirname "${BASH_SOURCE[0]}")"
[ -f "$CONFIG" ] || parar "O sistema ainda não está instalado nesta pasta. Rode primeiro: ./instalar.sh"
# Vale só o que está no arquivo, como no instalar.sh.
unset COMPOSE_PROJECT_NAME PORTA ENDERECO PASTA_DE_BACKUP USUARIO SENHA_DO_BANCO SEGREDO_DAS_SESSOES NOME_DO_BANCO DEMONSTRACAO

dc up -d --wait banco
echo "Conferindo o arquivo..."
# Lê o arquivo inteiro: um que foi copiado pela metade falha aqui, antes de qualquer mudança.
conteudo="$(no_banco pg_restore --list < "$arquivo")" && no_banco pg_restore --file=/dev/null < "$arquivo" || parar "Este arquivo está estragado ou não é um backup. Nada mudou. Tente com outro."
[[ $conteudo == *"TABLE DATA public lojas "* ]] || parar "Este arquivo é de outro programa, e não do PDV. Nada mudou."

# Quem volta de uma atualização trocou os arquivos desta pasta, mas a imagem montada ainda é a da versão nova.
dc build -q sistema || echo "Não consegui montar a versão desta pasta, talvez por falta de internet. Se você não trocou os arquivos dela, pode continuar. Se trocou, escreva outra coisa abaixo, para parar, e tente de novo com internet." >&2

cat << FIM

Você vai restaurar: $arquivo
  - O sistema fica desligado por alguns minutos. Ninguém pode estar vendendo.
  - Tudo volta a ser como era nesse backup: vendas, caixa, estoque, clientes, preços, pessoas e senhas.
  - O que foi registrado depois dele sai do sistema. Antes, faço um backup de como está agora.
FIM
read -rp "Para continuar, escreva $PALAVRA e aperte Enter: " resposta || resposta=
[ "$resposta" = "$PALAVRA" ] || parar "Nada mudou."

momento="$(date +%Y%m%d_%H%M%S)"
novo="pdv_novo_$momento" antigo="pdv_antes_$momento" copia="" trocando=nao pronto=nao

# O terminal pode já ter fechado: a frase também fica no arquivo.
avisar() { printf '%s %s\n' "$(date '+%d/%m/%Y %H:%M')" "$1" >> "$REGISTRO"; printf '\n%s\n' "$1" >&2; }

# Roda sempre que o comando acaba: com um erro, com Ctrl+C, com o terminal fechado ou com a conexão caída. O Docker não liga sozinho o que foi desligado à mão, e a loja não pode ficar assim.
terminar() {
  trap '' HUP INT TERM PIPE
  set +e
  [ $pronto = nao ] || return
  # Um arquivo que não aceita escrita, como o que um `sudo` deixou, não pode impedir a loja de ligar.
  { : >> "$REGISTRO"; } 2> /dev/null || REGISTRO=/dev/null
  # Cortado bem na hora da troca, só o banco sabe se ela aconteceu. A espera é para a troca que ainda está acabando lá dentro.
  local trocou=0
  [ $trocando = nao ] || { sleep 1; trocou="$(no_banco psql -U pdv -d postgres -tAc "SELECT count(*) FROM pg_database WHERE datname = '$antigo'" < /dev/null)"; }
  case "$trocou" in
    0) avisar "A restauração parou, e nada mudou: os dados de antes continuam valendo. Se houve um erro, ele está nas linhas acima. Ligando o sistema de novo..." ;;
    1) avisar "Os dados desse backup já estão valendo, mas o sistema ainda não subiu. Ligando de novo... Se ele não abrir em alguns minutos, volte ao que era antes: ./restaurar.sh $copia" ;;
    *) avisar "A restauração parou bem na hora da troca, e o banco não respondeu se ela aconteceu. Nada se perdeu: valem os dados de antes ou os desse backup. Ligando o sistema de novo... Entre nele e confira. Para voltar ao que era antes: ./restaurar.sh $copia" ;;
  esac
  # Longe do terminal (`setsid`), porque o docker volta a obedecer ao Ctrl+C mesmo que mandem ignorar. O que ele diz vai para o arquivo: escrever num terminal fechado o derrubaria.
  if setsid "${COMPOSE[@]}" up -d sistema backup < /dev/null >> "$REGISTRO" 2>&1; then avisar "O sistema foi ligado."; else avisar "O sistema não ligou. Rode: ./instalar.sh"; fi
}
trap terminar EXIT
trap 'exit 1' HUP INT TERM PIPE

dc stop sistema backup
copia="$(dc run --rm --no-deps backup agora < /dev/null)"
echo "$copia"
copia="$(sed -n 's/^PASTA_DE_BACKUP=//p' "$CONFIG")/${copia##*: }"
# Num banco novo, ao lado do que está valendo, que só sai do lugar se tudo der certo.
no_banco createdb -U pdv "$novo" < /dev/null
no_banco pg_restore -U pdv -d "$novo" --no-owner --single-transaction < "$arquivo"
# Um backup antigo ganha as tabelas desta versão.
NOME_DO_BANCO="$novo" dc run --rm --no-deps -T sistema python -m alembic upgrade head < /dev/null || parar "Este backup não serve para a versão do sistema que está nesta pasta. Quase sempre é porque ele foi feito por uma versão mais nova: use um backup mais antigo, ou ponha aqui a versão nova e rode de novo."
# Os dois nomes trocam juntos, ou nenhum. O banco antigo não é apagado.
trocando=sim
no_banco psql -U pdv -d postgres -q -v ON_ERROR_STOP=1 --single-transaction -c "ALTER DATABASE pdv RENAME TO $antigo" -c "ALTER DATABASE $novo RENAME TO pdv" < /dev/null
dc up -d --wait --wait-timeout 180 sistema backup
printf '\nPronto. O sistema voltou a ser como era nesse backup, e já está no ar.\nSe não era este: ./restaurar.sh %s\n' "$copia"
rm -f -- volta.txt # a atualização que não subiu, se houve uma, ficou para trás
pronto=sim
