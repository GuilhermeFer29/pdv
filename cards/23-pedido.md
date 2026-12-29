# Pedido registrado com número do dia, nome e mesa

## Por quê
O atendente anotava o pedido no papel ou no WhatsApp e somava de cabeça, e o dono não tinha registro do que foi vendido.

## Prova
| antes | depois |
| --- | --- |
| A API tinha produtos, estoque e clientes, mas não existia pedido | Pedido de balcão ou retirada com o valor calculado na API, número do dia por loja, nome e mesa no balcão; o mesmo pedido enviado de novo não duplica |

- Teste: `backend/tests/test_pedidos.py` (`PROVED: red before, green after`)
- Risco alto autorizado pelo dono em 28/12/2026: a regra nova marca todo pedido como risco alto, e exige 5 de 5, que ele teve.

## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. Revisor de segurança: 5 de 5 na primeira leitura; quebrou doze regras numa cópia e os testes acusaram, e misturou pedidos com mudança de produto e de estoque sem travar. As seis notas opcionais entram na etapa da tela de venda, entre elas recusar campo com nome errado, que hoje perde o recado sem avisar.

## Risco
`high: backend/app/models/pedidos.py`

## Desfazer
`git revert -m 1 <merge do pedido 23>` (ache com `git log --merges --grep "pedido 23"`):10 files changed, 546 insertions(+), 3 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
