# Taxa de entrega, digitada em cada pedido

## Por quê
O atendente cobra uma taxa diferente para cada bairro e não tinha onde pôr esse valor no pedido.

## Prova
| antes | depois |
| --- | --- |
| O total era só a soma dos itens | A taxa escrita na entrega soma no total que se confere, se paga e se devolve; balcão e retirada não aceitam taxa |

- Teste: `backend/tests/test_venda.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. Decisão do dono em 29/12/2026.

## Nota da revisão
5 de 5, depois de 3 rodada(s), por um modelo diferente, em chat novo. O código passou desde a primeira leitura: 14 quebras, todas pegas. O revisor deu 4 de 5 duas vezes por causa do PLANO.md: primeiro, trechos antigos que contradiziam as decisões novas; depois, uma lista que ainda citava a tela de produtos, que tinha acabado de entrar. Ele escreveu que daria 5 com esse item fora da lista; o item saiu no último commit, sem outra leitura.

## Risco
`high: backend/app/models/pedidos.py`

## Desfazer
`git revert -m 1 <merge do pedido 41>` (ache com `git log --merges --grep "pedido 41"`):9 files changed, 95 insertions(+), 34 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
