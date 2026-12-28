# Quantos de cada produto ainda dá para vender

## Por quê
O atendente aceitava o pedido de um x-bacon e só na chapa descobria que o bacon acabou; e a loja precisa vender mesmo antes de lançar o estoque de tudo.

## Prova
| antes | depois |
| --- | --- |
| A lista de produtos não dizia quanto dava para vender, e produto nunca contado aparecia como esgotado. | Cada produto diz quantos ainda dá para vender e a situação; no composto, manda o ingrediente que acabar primeiro. Produto nunca contado vende sem limite. Produto com movimento não troca de unidade nem vira composto. |

- Teste: `backend/tests/test_disponivel.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: quatro expectativas do pedido 15 passaram de esgotado para sem_contagem, por decisão do dono em 28/12/2026.

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. Revisor de segurança. Rodada 1: 4 de 5; todos os números conferidos à mão, mas o teste não distinguia o mínimo do composto do mínimo do ingrediente. Rodada 2: 5 de 5.

## Risco
`high: removed test lines`

## Desfazer
`git revert -m 1 <merge do pedido 20>` (ache com `git log --merges --grep "pedido 20"`):9 files changed, 267 insertions(+), 33 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
