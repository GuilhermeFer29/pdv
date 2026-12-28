# Peças da tela de venda

## Por quê
O atendente vai montar o pedido tocando em blocos de produto, e a tela de venda da fase 2 precisa dessas peças prontas e iguais ao DESIGN.md.

## Prova
| antes | depois |
| --- | --- |
| A galeria tinha só botão, selo, campo e cartão; não havia teste dessas peças. | Tipo de pedido, categorias, bloco de produto, linha do pedido e cartão da fila na galeria, conferidos contra o DESIGN.md. Nome comprido não empurra o preço; produto esgotado não adiciona e avisa a tela que foi tocado. |

- Teste: `frontend/tests/telas/pecas-de-venda.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: a foto da galeria muda e conta como arquivo grande.

## Nota da revisão
5 de 5, depois de 3 rodada(s), por um modelo diferente, em chat novo. Rodada 1: 4 de 5 (nome sem espaços empurrava o preço para fora do painel, nome de cliente esticava o cartão da fila, dois testes frouxos). Rodada 2: 4 de 5 (faltava conferir que o valor fica na linha do nome). Rodada 3: 5 de 5. Para a tela de venda: a fileira de categorias numa linha só com rolagem ainda não é conferida; preço mais selo Acabando pede bloco de uns 170 px, e cinco colunas em 1366 dão 164 px.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 10>` (ache com `git log --merges --grep "pedido 10"`):11 files changed, 392 insertions(+), 6 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
