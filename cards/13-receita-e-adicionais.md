# Produto composto, com receita e adicionais

## Por quê
O x-bacon não é uma lata na prateleira: é pão, hambúrguer e bacon. Sem a receita o sistema não sabe o que cada lanche gasta, e sem adicional não dá para cobrar o bacon extra.

## Prova
| antes | depois |
| --- | --- |
| Todo produto era vendido por unidade. Com as ajudas novas no código antigo, 59 dos 62 testes falham por comportamento. | O produto ganha tipo, receita e adicionais. Cada regra tem recusa em português: composto precisa de ingrediente, ingrediente não se repete, composto não é ingrediente, produto que já é ingrediente não vira composto. Ingrediente de outra loja não existe. A lista faz três consultas, com 0 ou 42 produtos. |

- Teste: `backend/tests/test_receita.py` (`PROVED: red before, green after`)


## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. Revisor de segurança: 5 de 5 na primeira leitura. Tirou a trava numa cópia e os dois testes de pedidos simultâneos falharam 5 vezes em 5; testou A e B virando ingrediente um do outro ao mesmo tempo, 10 em 10. Para saber: uma lista lida no meio de uma gravação pode mostrar aquele produto pela metade uma vez.

## Risco
`medium: normal code`

## Desfazer
`git revert -m 1 <merge do pedido 13>` (ache com `git log --merges --grep "pedido 13"`):9 files changed, 363 insertions(+), 16 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
