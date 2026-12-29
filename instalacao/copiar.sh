#!/usr/bin/env bash
# Faz a cópia inteira do banco. Roda no serviço "backup", que tem a mesma imagem do banco: o pg_dump precisa ser da mesma versão.
#   copiar.sh agora     faz uma cópia e termina
#   copiar.sh todo-dia  fica ligado: faz a de hoje, se falta, e depois uma por dia, de madrugada
set -euo pipefail
shopt -s nullglob
export TZ=America/Sao_Paulo
umask 077 # tem os dados de todos os clientes
PASTA="${PASTA:-/backups}"
HORA=03
GUARDAR=30

# Só conta como feita depois de terminar e de ser lida inteira: até lá o nome acaba em .parcial.
copiar() {
  local pronta parcial
  pronta="$PASTA/pdv-$(date +%F-%H%M%S).dump"
  parcial="$pronta.parcial"
  if pg_dump --format=custom --file="$parcial" && pg_restore --file=/dev/null "$parcial" && mv "$parcial" "$pronta"; then
    echo "Cópia feita: ${pronta##*/}"
  else
    rm -f -- "$parcial"
    echo "A cópia não foi feita. O motivo está nas linhas acima." >&2
    return 1
  fi
}

# Apaga uma a uma, e só o que este serviço fez, pelo nome inteiro. A ordem dos nomes é a das datas.
# A de data no futuro é de um relógio que esteve, ou está, errado. Não ocupa vaga, porque tomaria a da cópia que acabou de ser feita, nem é apagada, porque pode ser a mais nova de verdade.
apagar_antigas() {
  local dia='[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9]' copias=() do_futuro=0 agora copia interrompida i
  agora="$PASTA/pdv-$(date +%F-%H%M%S).dump"
  for copia in "$PASTA"/pdv-$dia.dump; do
    if [[ $copia > $agora ]]; then do_futuro=$((do_futuro + 1)); else copias+=("$copia"); fi
  done
  for ((i = 0; i < ${#copias[@]} - GUARDAR; i++)); do rm -f -- "${copias[i]}"; done
  ((do_futuro == 0)) || echo "Atenção: $do_futuro cópias têm data no futuro. Confira o relógio do computador. Elas ficam guardadas até alguém decidir."
  # A que ficou pela metade porque o computador desligou.
  for interrompida in "$PASTA"/pdv-$dia.dump.parcial; do
    [[ $interrompida == "$PASTA/pdv-$(date +%F)"* ]] || rm -f -- "$interrompida"
  done
}

todo_dia() {
  local acabou_de_ligar=sim de_hoje
  while true; do
    de_hoje=("$PASTA/pdv-$(date +%F)"-*.dump)
    if ! pg_isready --quiet; then
      sleep 5
    elif ((${#de_hoje[@]} == 0)) && [[ $acabou_de_ligar == sim || ! $(date +%H) < $HORA ]] && ! { copiar && apagar_antigas; }; then
      sleep 300
    else
      acabou_de_ligar=nao
      sleep 60
    fi
  done
}

case "${1:-}" in
  agora) copiar ;;
  todo-dia) todo_dia ;;
  *) echo "Uso: copiar.sh agora | todo-dia" >&2 && exit 1 ;;
esac
