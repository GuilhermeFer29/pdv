# Tela da cozinha, para ler a dois metros

## Por quê
Quem cozinha lia papel amassado, não sabia o que vinha primeiro e tirava a cebola do lanche errado.

## Prova
| antes | depois |
| --- | --- |
| A API tinha a fila e o pronto, mas quem entrava com o perfil da cozinha lia que não havia tela para ele | Um cartão por pedido, do mais antigo ao mais novo, com o que tirar em destaque; Pronto com Desfazer por 5 segundos, som de pedido novo, atrasado e cancelado à vista |

- Teste: `frontend/tests/telas/cozinha.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. Foto: docs/telas/cozinha.png. A passada com a API de verdade foi feita por quem construiu, com um banco de teste, no código inicial e de novo depois das primeiras correções: nove pedidos, um com 50 itens, lista rolada e cancelado fora da vista.

## Nota da revisão
5 de 5, depois de 3 rodada(s), por um modelo diferente, em chat novo. A primeira leitura deu 2 de 5: com a lista rolada, um toque marcava o pedido errado, e um pedido grande escondia o Pronto dos vizinhos. A segunda deu 3: o pedido que chegava puxava a tela para o fim. Tudo corrigido e com teste, a terceira deu 5 de 5. Notas opcionais guardadas para os ajustes finais.

## Risco
`high: frontend/src/api/cozinha.ts`

## Desfazer
`git revert -m 1 <merge do pedido 44>` (ache com `git log --merges --grep "pedido 44"`):25 files changed, 897 insertions(+), 8 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
