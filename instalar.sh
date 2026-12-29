#!/usr/bin/env bash
# Instala o PDV neste computador ou, se ele já está instalado, atualiza para a versão desta pasta. O manual é o docs/instalar.md.
# Uso: ./instalar.sh      Com outra porta, só na primeira vez: PORTA=8090 ./instalar.sh
# Uma loja de demonstração, também só na primeira vez e numa pasta só dela: DEMONSTRACAO=sim PORTA=8090 ./instalar.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
CONFIG=instalacao.env
VOLTA=volta.txt # só existe depois de uma atualização que não subiu: a cópia de antes dela

parar() { printf '\n%s\n' "$1" >&2; exit 1; }
dc() { docker compose --env-file "$CONFIG" -f docker-compose.instalacao.yml "$@"; }
sortear() { od -An -v -N32 -tx1 /dev/urandom | tr -d ' \n'; }
valor() { sed -n "s/^$1=//p" "$CONFIG"; }
perguntar_ao_banco() { dc exec -T banco psql -U pdv -d pdv -v ON_ERROR_STOP=1 -tAc "$1" < /dev/null; }
copiar() {
  copia="$(dc run --rm --no-deps backup agora < /dev/null)" || parar "O backup não foi feito, e por isso parei aqui. Confira se há espaço no disco e se a pasta $pasta existe. $1"
  echo "$copia"
  copia="$pasta/${copia##*: }"
}

criar_config() {
  local demonstracao=nao projeto=pdv-loja porta="${PORTA:-8080}" novo
  [ "${DEMONSTRACAO-}" != sim ] || demonstracao=sim projeto=pdv-demonstracao
  projeto="${COMPOSE_PROJECT_NAME:-$projeto}"
  [[ $porta =~ ^[0-9]{1,5}$ ]] || parar "A porta é um número, assim: PORTA=8090 ./instalar.sh"
  # Uma senha nova não abriria o banco que já existe.
  ! docker volume inspect "${projeto}_banco" > /dev/null 2>&1 || parar "Já há dados de uma instalação neste computador, mas falta o arquivo $CONFIG, que tem a senha deles. Traga o arquivo de volta para esta pasta e rode de novo. Se ele se perdeu, o docs/instalar.md diz o que fazer."
  ! (exec 3<> "/dev/tcp/127.0.0.1/$porta") 2> /dev/null || parar "A porta $porta já é usada por outro programa. Escolha outra, assim: PORTA=8090 ./instalar.sh"
  novo="$(mktemp "$CONFIG.XXXXXX")" # nasce legível só por quem instala
  cat > "$novo" << FIM
# Criado pelo ./instalar.sh. Tem segredos: não mande a ninguém. Depois de mudar algo aqui, rode o ./instalar.sh de novo.
COMPOSE_PROJECT_NAME=$projeto
PORTA=$porta
# 0.0.0.0 abre o sistema para os aparelhos da rede da loja. Na internet, atrás do servidor com HTTPS, troque por 127.0.0.1
ENDERECO=0.0.0.0
PASTA_DE_BACKUP=./backups
# Se esta é uma loja de demonstração. Não troque: uma loja de verdade e uma demonstração nunca usam o mesmo banco.
DEMONSTRACAO=$demonstracao
# Quem é o dono dos arquivos de backup.
USUARIO=$(id -u):$(id -g)
# Não mude: o banco e as sessões dependem destes dois.
SENHA_DO_BANCO=$(sortear)
SEGREDO_DAS_SESSOES=$(sortear)
FIM
  mv "$novo" "$CONFIG"
}

criar_loja() {
  local terminal=() resposta
  [ -t 0 ] || terminal=(-T)
  echo
  read -rp "Ainda não há nenhuma loja. Criar agora? Responda n se você vai trazer um backup. (s/n) " resposta || resposta=n
  if [[ $resposta == [nN]* ]]; then
    echo "Tudo bem. Para trazer o backup: ./restaurar.sh <arquivo>. Para criar a loja depois: ./instalar.sh"
    return
  fi
  dc exec "${terminal[@]}" sistema python -m scripts.criar_loja || parar "A loja não foi criada. O sistema já está instalado: rode ./instalar.sh para tentar de novo."
  copiar "A loja já foi criada."
}

mostrar_enderecos() {
  local porta rede
  porta="$(valor PORTA)"
  rede="$(ip -4 route get 192.0.2.1 2> /dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p')" || true
  printf '\nPronto, o sistema está no ar.\n  Neste computador: http://localhost:%s\n' "$porta"
  [ "$(valor ENDERECO)" = 127.0.0.1 ] || printf '  No tablet da cozinha e nos outros aparelhos da rede da loja: http://%s:%s\n' "${rede:-<o número deste computador na rede>}" "$porta"
  printf '  Os backups ficam em: %s\n' "$(valor PASTA_DE_BACKUP)"
  if [ "$(systemctl is-enabled docker 2> /dev/null)" = disabled ]; then
    printf '\nAtenção: o Docker não liga sozinho com o computador, e sem ele o sistema também não. Rode uma vez: sudo systemctl enable docker\n'
  fi
}

command -v docker > /dev/null || parar "Falta o Docker neste computador. O docs/instalar.md diz como instalar."
docker compose version > /dev/null 2>&1 || parar "Falta o Docker Compose, que vem junto do Docker. O docs/instalar.md diz como instalar."
docker info > /dev/null 2>&1 || parar "O Docker está instalado, mas não respondeu. Veja se ele está ligado e se o seu usuário pode usá-lo: o docs/instalar.md diz como."
[ -f "$CONFIG" ] || criar_config
# Daqui em diante vale só o que está no arquivo: o Compose daria razão ao que viesse junto do comando.
unset COMPOSE_PROJECT_NAME PORTA ENDERECO PASTA_DE_BACKUP USUARIO SENHA_DO_BANCO SEGREDO_DAS_SESSOES NOME_DO_BANCO DEMONSTRACAO
chmod 600 "$CONFIG"
pasta="$(valor PASTA_DE_BACKUP)" copia=""
[[ $pasta == /* || $pasta == ./* ]] || parar "No $CONFIG, a PASTA_DE_BACKUP precisa ser o caminho inteiro da pasta, que começa com uma barra, como /mnt/disco2/backups."
# O sistema, que roda com outro usuário, lê os nomes das cópias. O conteúdo, só quem instalou.
mkdir -p "$pasta" && chmod a+rx "$pasta" && [ -w "$pasta" ] || parar "Não consigo usar a pasta de backup, $pasta. Confira se o disco está ligado e se a pasta é sua."

# Se está funcionando, qualquer falha de antes já se resolveu.
[ "$(dc ps --format '{{.Health}}' sistema)" != healthy ] || rm -f -- "$VOLTA"
echo "Montando o sistema. Na primeira vez leva alguns minutos."
dc build sistema || parar "Não foi possível montar o sistema. Confira a internet e rode de novo. Se ele já estava instalado, continua como estava."
dc up -d --wait banco
tabelas="$(perguntar_ao_banco "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")"
[ "$tabelas" = 0 ] || copiar "Nada foi atualizado: o sistema continua como estava."
if ! dc up -d --wait --wait-timeout 180 sistema; then
  dc logs --tail 25 sistema >&2
  [ -n "$copia" ] || parar "O sistema não subiu. O motivo está nas linhas acima. Mande essas linhas a quem fez a instalação."
  # A de agora só serve na primeira falha: depois dela, o banco já pode ter as tabelas da versão nova, que a anterior não abre.
  [ -f "$VOLTA" ] || echo "$copia" > "$VOLTA"
  volta="$(cat "$VOLTA")" cuidado=""
  # Se o sistema voltou por outro caminho depois daquela falha, o nome guardado ficou velho, e só a pessoa sabe.
  [ "$volta" = "$copia" ] || cuidado="
Esse backup é de $(sed -E 's/.*pdv-([0-9]+)-([0-9]+)-([0-9]+)-([0-9]{2})([0-9]{2}).*/\3\/\2\/\1 às \4:\5/' "$VOLTA"), de quando uma atualização falhou pela primeira vez. Se o sistema voltou a funcionar depois disso, ele é velho demais: não o use, e chame quem fez a instalação."
  parar "O sistema não subiu. O motivo está nas linhas acima. Se era uma atualização, volte para a versão anterior assim:
  1. Ponha de volta nesta pasta os arquivos da versão anterior.
  2. Rode: ./restaurar.sh $volta$cuidado"
fi
rm -f -- "$VOLTA"
# Antes das perguntas, para uma loja criada mais tarde também ter cópia. E sempre um contêiner novo: o copiar.sh é um arquivo solto, e o antigo ficaria com o antigo.
dc up -d --no-deps --force-recreate backup
if [ "$(valor DEMONSTRACAO)" = sim ]; then
  dc exec -T sistema python -m scripts.semear --demonstracao < /dev/null || parar "A demonstração não foi criada. O motivo está na linha acima."
elif [ "$(perguntar_ao_banco 'SELECT count(*) FROM lojas')" = 0 ]; then
  criar_loja
fi
mostrar_enderecos
