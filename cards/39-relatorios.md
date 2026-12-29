# Relatório do dia, com quanto a loja ganhou

## Por quê
O dono não sabia no fim do dia quanto vendeu, o que mais saiu nem quanto sobrou.

## Prova
| antes | depois |
| --- | --- |
| Pedidos, pagamentos, estoque e caixa guardados, sem nada que os juntasse | Hoje, ontem, 7 dias, este mês ou outras datas: vendido, formas de pagamento, produtos, horário de pico, ganho pelo custo da hora da venda, perdas e cancelamentos |

- Teste: `backend/tests/test_relatorios.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. Foto: docs/telas/relatorios.png. Também conserta um teste do menu que falhava às vezes na linha principal (24 vezes em 24 depois do conserto).

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. As contas fecharam desde a primeira leitura, com dias montados à mão pelo revisor. Ele deu 4 de 5 por dois textos da tela: mandava cadastrar um custo que já existia e escondia o cancelado num dia sem venda. Corrigidos e com teste, a segunda deu 5 de 5.

## Risco
`high: backend/app/models/pedidos.py`

## Desfazer
`git revert -m 1 <merge do pedido 39>` (ache com `git log --merges --grep "pedido 39"`):25 files changed, 982 insertions(+), 17 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
