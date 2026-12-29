# Cupom na tela: via do cliente e via da cozinha

## Por quê
O cliente que pede o comprovante, sobretudo na entrega, não tinha o que receber; e quem apresenta o sistema a uma loja não tinha como mostrar o cupom sem impressora.

## Prova
| antes | depois |
| --- | --- |
| Não existia cupom. Os 8 testes novos falham na linha construcao. | Os 8 testes novos passam. Na linha toda: 237 de telas, 162 de unidade e 740 da API. Fotos: docs/telas/cupom-cozinha.png e docs/telas/cupom-cliente.png. |

- Teste: `frontend/tests/telas/cupom.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. A ordem o previa por causa das linhas de testes que mudam; o classificador apontou antes frontend/src/pagamento.ts, onde a única mudança é a palavra export numa função que soma, sem mudar conta. Nos testes da venda e da fila só entrou o botão novo, nenhuma conferência saiu. Não testado: impressora térmica de verdade.

## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. Nenhuma nota obrigatória. O revisor rodou numa cópia as telas do cupom, da fila e da venda e os testes de unidade, conferiu que a via da cozinha não leva telefone, endereço nem preço, e que 50 itens saem inteiros. As notas opcionais (emoji cortado ao meio, tab na observação, folha de 297 mm para cupom curto) foram anotadas para uma ordem futura.

## Risco
`high: frontend/src/pagamento.ts`

## Desfazer
`git revert -m 1 <merge do pedido 40>` (ache com `git log --merges --grep "pedido 40"`):16 files changed, 467 insertions(+), 19 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
