# Caixa e janela de pagamento, com troco, divisão e fechamento

## Por quê
O atendente, sozinho no balcão, recebia em quatro formas com fila na frente e fazia o troco de cabeça.

## Prova
| antes | depois |
| --- | --- |
| A API abria e fechava o caixa, mas nenhuma tela usava | Abrir, sangria, suprimento, pedidos a receber e fechamento que só mostra o esperado depois da contagem; pagamento em um toque, com troco, atalhos de notas e divisão |

- Teste: `frontend/tests/telas/pagamento.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. Fotos: docs/telas/caixa.png e docs/telas/pagamento.png. Com a API de verdade, um dia de exemplo fechou no centavo com a conta feita à mão (esperado R$ 165,00). caixa.spec.ts também passa na suíte inteira.

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. A primeira leitura deu 3 de 5 e achou dois defeitos em dinheiro: o toque duplo passava por cima da pergunta de valor estranho, e a sangria sem resposta podia ser lançada duas vezes. Corrigidos e com teste, a segunda deu 5 de 5. Notas opcionais guardadas para os ajustes finais.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 36>` (ache com `git log --merges --grep "pedido 36"`):34 files changed, 992 insertions(+), 16 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
