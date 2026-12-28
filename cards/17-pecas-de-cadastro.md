# Menu, tabela e medidor de estoque

## Por quê
Dono e atendente não tinham como ir de uma tela a outra nem ver uma lista de produtos com o estoque; todas as telas de cadastro usam essas peças.

## Prova
| antes | depois |
| --- | --- |
| A galeria não tinha menu, tabela, ícones nem medidor. | Menu de 88 px com ícone e palavra, tabela com números à direita que abre a linha por toque ou teclado, e medidor em quatro estados, com a palavra junto da cor. Produto nunca contado mostra Sem contagem. |

- Teste: `frontend/tests/telas/pecas-de-cadastro.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: a foto da galeria muda e conta como arquivo grande.

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. Rodada 1: 3 de 5; em tela estreita o nome do produto era espremido até 75 px, e três conferências estavam frouxas. Rodada 2: 5 de 5; o revisor quebrou cada ponto numa cópia e os testes acusaram.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 17>` (ache com `git log --merges --grep "pedido 17"`):9 files changed, 399 insertions(+)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
