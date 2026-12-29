# Loja de demonstração, para as fotos e para apresentar a clientes

## Por quê
Quem queria mostrar o sistema abria uma loja vazia, com relatório sem venda nenhuma, e quem só queria olhar precisava de cadastro e senha.

## Prova
| antes | depois |
| --- | --- |
| O comando da loja de exemplo criava só os cadastros. A tela de entrar pedia e-mail e senha | Com DEMONSTRACAO=sim, uma lanchonete com 30 dias de vendas inventadas que fecham no centavo, a fila de agora e entrada com um toque. Um comando volta tudo ao início. Numa loja comum nada disso existe |

- Teste: `backend/tests/test_demonstracao.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: entrada no sistema, configuração e apagar dados de demonstração. Mudança decidida pelo dono em 29/12/2026: sem publicar na internet, a volta ao início é só por comando. Conferido também em contêineres de verdade: instalar do zero, instalar de novo, voltar ao início e recusar com uma loja de verdade no banco

## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. 5 de 5 na primeira leitura, que tentou abrir uma loja comum sem senha e apagar dados dela, e não conseguiu. Outra leitura, só da junção com os pedidos 42 e 45, manteve a nota: as rotas novas de senha também são recusadas na demonstração.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 48>` (ache com `git log --merges --grep "pedido 48"`):31 files changed, 984 insertions(+), 22 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
