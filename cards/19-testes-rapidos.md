# Testes da API mais rápidos

## Por quê
Cada prova, revisão e conferência espera a rodada inteira, que cresce a cada pedido.

## Prova
| antes | depois |
| --- | --- |
| As tabelas eram recriadas antes de cada teste: a rodada completa levava 145 segundos. | As tabelas são criadas uma vez por rodada e só esvaziadas entre um teste e outro: 53 segundos. Cada teste continua começando vazio e do número 1. |

- Teste: `backend/tests/test_banco_de_teste.py` (`PROVED: red before, green after`)
- Risco alto não estava na ordem (linhas da preparação dos testes foram trocadas) e entrou autorizado pelo dono em 28/12/2026. Nenhum teste passou a conferir menos.

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. Rodada 1: 4 de 5; um atalho (não esperar o disco) fazia o teste de duas contagens simultâneas pegar o erro só em 2 de cada 3 vezes. O atalho saiu. Rodada 2: 5 de 5; sem a trava do estoque, o teste pegou o erro em 30 de 30.

## Risco
`high: removed test lines`

## Desfazer
`git revert -m 1 <merge do pedido 19>` (ache com `git log --merges --grep "pedido 19"`):3 files changed, 46 insertions(+), 6 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
