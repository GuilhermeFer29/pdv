# Fila, cozinha e cancelamento, com volta do estoque e do dinheiro

## Por quê
A cozinha não sabia qual pedido vinha primeiro, o atendente não via o que estava pronto e ninguém conseguia desfazer um pedido errado.

## Prova
| antes | depois |
| --- | --- |
| O pedido entrava, baixava o estoque e podia ser pago, mas ficava na fila para sempre | Fila com os prontos e os atrasados primeiro, pronto, desfazer e entregue; cancelar devolve o estoque e o dinheiro exatamente como saíram, e o pedido pago pede a senha do dono |

- Teste: `backend/tests/test_cancelamento.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. Quem cancela foi decidido pelo dono em 28/12/2026. test_fila.py também passa na suíte inteira (720 testes).

## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. 5 de 5 na primeira leitura: cerca de 90 rodadas de disputa, com cada cancelamento devolvendo estoque e dinheiro uma vez só, e 12 senhas erradas juntas barradas depois da quinta. Notas opcionais guardadas para os ajustes finais.

## Risco
`high: backend/app/models/caixa.py`

## Desfazer
`git revert -m 1 <merge do pedido 33>` (ache com `git log --merges --grep "pedido 33"`):27 files changed, 958 insertions(+), 41 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
