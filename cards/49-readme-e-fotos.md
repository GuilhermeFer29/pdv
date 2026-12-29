# README para quem chega pelo portfólio, com fotos, e o banco que não guarda mais dado de cliente no registro

## Por quê
Quem abria o repositório encontrava um texto só para quem já desenvolve, sem uma foto. E o banco da loja instalada escrevia no próprio registro o telefone de cada cadastro repetido.

## Prova
| antes | depois |
| --- | --- |
| 60 linhas, sem foto, que começavam pela instalação | O que é, dez fotos, o passo a passo da demonstração, o que ele não faz e a licença |
| O registro do banco: `DETAIL: Key (loja_id, telefone)=(1, 29900004901) already exists.` | Só o tipo do erro e o comando, com `$1, $2` no lugar dos dados |

- Testes: `backend/tests/test_readme.py` (novo) e um a mais em `backend/tests/test_instalacao.py`
- Fotos: `docs/fotos/`, refeitas por um comando, que está em `docs/desenvolver.md`
- Os passos do README, um a um, numa cópia limpa (`git clone`), com banco e portas à parte:
  - Configuração: o `backend/.env` nasceu com um segredo de 64 letras.
  - Tabelas: dez linhas `Running upgrade`. Loja de exemplo: os três e-mails de entrada.
  - API: `/api/saude` respondeu `{"status":"ok"}`. Site de desenvolvimento: a página abriu.
  - Demonstração sem montar a imagem: "A Lanchonete Modelo de demonstração foi criada", e `Uvicorn running on` com o endereço. Pelo navegador, um pedido foi vendido com adicional, pago em Pix, ficou pronto na cozinha, foi entregue na fila e entrou no relatório de hoje, sem erro no console. Depois do Ctrl+C, o terminal continuou sem as variáveis da demonstração.
- O registro curto do banco foi visto num PostgreSQL 16 de verdade, numa sessão com a mesma opção. Falta ver num contêiner instalado.
- Não rodado aqui: o caminho com Docker (`./instalar.sh`), o `docker compose up` do banco e o `npm run test:completo`.

## Nota da revisão
A preencher por quem revisar.

## Risco
`high: too big to check`: o classificador conta 999 linhas para cada foto. Sem elas são cerca de 550, acima das 500 da ordem.

## Desfazer
`git revert -m 1 <merge do pedido 49>` (ache com `git log --merges --grep "pedido 49"`). Numa loja já instalada, rode o `./instalar.sh` depois.

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
