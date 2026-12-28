# Estoque como livro de movimentos

## Por quê
O dono não sabia quanto tinha de pão, hambúrguer e refrigerante, nem o que se perdeu; o atendente descobria que acabou só na hora de fazer o lanche.

## Prova
| antes | depois |
| --- | --- |
| Não havia entrada, perda, contagem nem saldo: os 81 testes novos nem carregam. | Entradas, perdas com motivo e contagens viram linhas de um livro que nunca é alterado; o saldo é sempre a soma. Situação ok, acabando ou esgotado. A cozinha não vê estoque, e o atendente não conta. Duas contagens ao mesmo tempo não erram o saldo. |

- Teste: `backend/tests/test_estoque.py` (`PROVED: red before, green after`)


## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. Revisor de segurança: 5 de 5 na primeira leitura; sem a trava, o teste das duas contagens falhou 5 vezes em 5, e 30 rodadas misturando contagem, entrada e gravação de produto não travaram. Para decidir com o dono: trocar a unidade de um produto (kg para g) reinterpreta todo o livro dele por mil; e um produto por unidade com estoque pode virar composto, e o saldo some da lista.

## Risco
`medium: normal code`

## Desfazer
`git revert -m 1 <merge do pedido 15>` (ache com `git log --merges --grep "pedido 15"`):9 files changed, 395 insertions(+), 3 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
