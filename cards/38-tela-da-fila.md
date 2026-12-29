# Tela da fila, com o pedido inteiro, a correção do pagamento e o cancelamento

## Por quê
O atendente gritava para saber se ficou pronto, procurava no caderno o endereço da entrega e não tinha como cancelar um pedido errado.

## Prova
| antes | depois |
| --- | --- |
| A API tinha a fila, o entregue, a correção e o cancelamento, mas nenhuma tela mostrava | Pedidos abertos com os prontos e os atrasados primeiro, e os do dia; o pedido inteiro com pronto, entregue, receber, corrigir a forma e cancelar, que diz o que acontece com o estoque e o dinheiro |

- Teste: `frontend/tests/telas/fila.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. Fotos: docs/telas/fila.png e fila-pedido.png. Tamanho: 1.014 linhas com a ordem, 14 acima do limite. Risco aceito e dito ao dono: a senha do dono fica num campo de texto com as letras escondidas, para o navegador não oferecer salvá-la, e um leitor de tela pode dizê-la enquanto é digitada. Com a API de verdade, antes das correções: receber com troco, corrigir para Pix, pronto, entregue, cancelar pago e não pago, gaveta sem dinheiro, espera por tentativas e caixa fechado.

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. A primeira leitura deu 3 de 5: a resposta atrasada de um pedido fechava a janela de outro. Corrigido, com 24 testes, a segunda deu 5 de 5. A junção com a tela de venda, feita depois, não teve outra leitura: uniu o menu e o gancho comum, e o teste da fila na venda passou a conferir que nada é perguntado enquanto uma resposta não chega.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 38>` (ache com `git log --merges --grep "pedido 38"`):32 files changed, 993 insertions(+), 21 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
