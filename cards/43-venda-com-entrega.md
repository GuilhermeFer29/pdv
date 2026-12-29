# Venda com cliente, entrega com taxa na hora e volta da venda interrompida

## Por quê
O atendente copiava o endereço à mão e podia esquecer a taxa; o cliente de sempre repetia tudo a cada pedido; e um pedido grande se perdia se a luz caísse ou a página recarregasse.

## Prova
| antes | depois |
| --- | --- |
| A venda só fazia balcão e retirada, e o pedido em montagem sumia ao recarregar. Os testes novos falham na linha construcao. | Entrega com cliente, endereço e taxa escrita na hora; Repetir último pedido; Retomar ou Descartar a venda interrompida. Os 22 testes desta ordem passam. Na linha toda: 261 de telas, 166 de unidade e 819 da API. Foto: docs/telas/venda-entrega.png. |

- Teste: `frontend/tests/telas/entrega.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. Tamanho acima do limite: cerca de 1.180 linhas contra 1.000, por causa dos consertos da revisão e dos testes deles. Um teste antigo mudou de regra: 'é enviado de novo, igual' descrevia o comportamento errado e agora exige que a tela pergunte antes e que só um pedido fique registrado; a revisão conferiu que nenhum teste ficou mais frouxo do que a regra pede. A primeira prova falhou por tempo esgotado; a causa provável era um defeito de verdade, um toque perdido logo depois de escolher o cliente com a máquina lenta, também corrigido com teste. Passagem com a API de verdade em nove passos, sem pedido duplicado. Limite conhecido: com vendas abertas em duas abas, só a última que mudou fica guardada.

## Nota da revisão
5 de 5, depois de 3 rodada(s), por um modelo diferente, em chat novo. Na primeira leitura, 3 de 5, com quatro defeitos: a taxa de um endereço ficava em outro, Retomar mandava à cozinha um pedido que nunca tinha chegado, navegador cheio deixava a tela em branco, e uma segunda aba apagava a venda da primeira. Todos corrigidos com teste. Na segunda, 5 de 5, com uma regressão pequena (venda guardada estragada deixava a tela em branco), corrigida e lida de novo: 5 de 5.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 43>` (ache com `git log --merges --grep "pedido 43"`):25 files changed, 1052 insertions(+), 120 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
