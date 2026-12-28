# Mostrar e ler dinheiro e quantidade sem erro de centavo

## Por quê
Toda tela mostra preço, total, troco ou estoque: um centavo errado na tela vira diferença no caixa.

## Prova
| antes | depois |
| --- | --- |
| Não havia como mostrar nem ler dinheiro: o teste falha por falta do arquivo. | Centavos viram R$ 1.234,56 e o que a pessoa digita vira centavos; o que não é valor é recusado; 0,10 + 0,20 dá exatamente 0,30. 67 casos conferidos. |

- Teste: `frontend/tests/unidade/formato.test.ts` (`PROVED: red before, green after`)


## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. Rodada 1: 4 de 5; achou dois erros reais (0.500 lido como R$ 500,00 e 1.000 unidades lido como 1) e um teste fraco. Rodada 2: 5 de 5, os três conferidos rodando. Depois da leitura só mudou uma frase da ordem, como o revisor sugeriu.

## Risco
`medium: normal code`

## Desfazer
`git revert -m 1 <merge do pedido 07>` (ache com `git log --merges --grep "pedido 07"`):3 files changed, 130 insertions(+)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
