# Pedido completo, com adicional, entrega e baixa do estoque

## Por quê
O atendente não conseguia registrar o bacon extra nem um pedido de entrega, e o dono vendia uma lata e continuava vendo a lata no estoque.

## Prova
| antes | depois |
| --- | --- |
| O pedido só aceitava balcão e retirada, sem adicional e sem cliente do cadastro, e não mexia no estoque | O pedido leva adicionais, cliente e endereço, baixa o estoque na mesma gravação e recusa o que não basta; há também os últimos pedidos do cliente e os mais vendidos |

- Teste: `backend/tests/test_venda.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. Além de test_pedidos.py, mudaram ajudas.py, test_estoque.py, test_receita.py e test_migracoes.py, para os campos novos e a recusa de adicional repetido, sem conferir menos.

## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. 5 de 5 na primeira leitura: misturou pedidos com edição de produto, categoria, cliente e estoque ao mesmo tempo em 25 rodadas, sem erro nem travamento. Notas opcionais guardadas para os ajustes finais.

## Risco
`high: backend/app/models/estoque.py`

## Desfazer
`git revert -m 1 <merge do pedido 31>` (ache com `git log --merges --grep "pedido 31"`):16 files changed, 685 insertions(+), 58 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
