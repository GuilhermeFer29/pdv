# Loja de exemplo pronta para entrar, código de barras e preço de custo

## Por quê
O dono subia o sistema e não conseguia entrar, porque o banco nascia sem loja nem usuário; não dava para vender passando a lata no leitor nem saber quanto se ganha em cada produto.

## Prova
| antes | depois |
| --- | --- |
| Banco vazio depois de criar as tabelas; produto sem código de barras e sem custo | Um comando cria a Lanchonete Modelo com três usuários, quinze produtos, estoque e clientes inventados; o produto tem código de barras único na loja e custo que só o dono vê |

- Teste: `backend/tests/test_semear.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: entra uma migração, e linhas de testes que já existem mudam.

## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. 5 de 5 na primeira leitura: rodou o comando duas vezes ao mesmo tempo, cortou no meio, cadastrou o mesmo código dez vezes juntas e aplicou a migração num banco com dados. As notas opcionais, quase todas do README, entram na próxima ordem que mexer nele.

## Risco
`high: backend/app/models/catalogo.py`

## Desfazer
`git revert -m 1 <merge do pedido 29>` (ache com `git log --merges --grep "pedido 29"`):14 files changed, 570 insertions(+), 30 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
