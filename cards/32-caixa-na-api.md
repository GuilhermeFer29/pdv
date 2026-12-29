# Caixa e pagamento, com troco, pagamento dividido e fechamento

## Por quê
O atendente recebia em dinheiro, Pix e cartão, anotava no papel e no fim do dia não sabia por que faltava dinheiro.

## Prova
| antes | depois |
| --- | --- |
| O pedido nascia a receber e nada o pagava; não existia caixa | Abrir com o dinheiro da gaveta, receber em quatro formas com troco e divisão, corrigir a forma, sangria e suprimento, e fechar contando antes de ver o esperado |

- Teste: `backend/tests/test_caixa.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. test_pagamento.py também passa na suíte inteira (672 testes).

## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. 5 de 5 na primeira leitura: montou um dia próprio e a conta bateu no centavo, quebrou seis regras numa cópia e os testes pegaram todas, e fez 22 rajadas ao mesmo tempo sem erro. Notas opcionais guardadas para os ajustes finais.

## Risco
`high: backend/app/models/caixa.py`

## Desfazer
`git revert -m 1 <merge do pedido 32>` (ache com `git log --merges --grep "pedido 32"`):18 files changed, 987 insertions(+), 9 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
