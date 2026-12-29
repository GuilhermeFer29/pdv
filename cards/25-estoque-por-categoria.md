# Estoque só nas categorias que precisam

## Por quê
Lanche e porção não têm contagem, e o sistema mostrava quantos dava para vender de tudo; só bebida precisa de controle.

## Prova
| antes | depois |
| --- | --- |
| Todo produto entrava no estoque e mostrava uma quantidade | Cada categoria diz se controla estoque: bebidas controlam, lanches vendem sem limite e não aparecem no estoque; o saldo diz a categoria, para a tela separar |

- Teste: `backend/tests/test_estoque_por_categoria.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: mudam linhas de testes que já existem, e entra a migração.

## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. Revisor de Python e banco: 5 de 5 na primeira leitura; quebrou dez regras numa cópia e os testes acusaram, e 750 pedidos misturados não travaram. Conferiu depois a migração, num banco com categorias já gravadas. Duas conferências que faltam estão em ajustes finais.

## Risco
`high: backend/migrations/versions/6809bebb68da_categoria_diz_se_controla_estoque.py`

## Desfazer
`git revert -m 1 <merge do pedido 25>` (ache com `git log --merges --grep "pedido 25"`):11 files changed, 312 insertions(+), 37 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
