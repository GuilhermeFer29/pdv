# README passo a passo, com fotos

## Por quê
Quem chegava pelo portfólio encontrava um texto só para quem já desenvolve o projeto, sem uma foto, e quem queria rodar não sabia por onde começar.

## Prova
| antes | depois |
| --- | --- |
| 60 linhas, começando pela instalação, com metade sobre migração, e retratos de teste com pouca coisa na tela | O que é, o que faz tela por tela, com dez fotos, e os passos numerados para ver funcionando, com o que aparece quando dá certo e o que fazer quando dá errado. Seguido numa cópia limpa, com Docker de verdade: um comando, e o sistema subiu |

- Teste: `backend/tests/test_readme.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem, pelas fotos e pela configuração da instalação. O banco da loja instalada não guarda mais dado de cliente no registro dele, autorizado pelo dono em 29/12/2026: com o mesmo telefone cadastrado duas vezes numa instalação de verdade, o registro mostra o erro, sem o número. A frase sobre os agentes de IA é do dono. Tamanho: cerca de 580 linhas, acima das 500, pelos textos

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. Primeira leitura: 3 de 5, por textos: faltava pedir o git, o plano dizia que tudo das fases 0 a 2 estava pronto, e três coisas ficaram de fora, e havia caminhos de pasta que ninguém de fora abre. Corrigidos. A leitura varreu o projeto inteiro atrás de segredo, senha e dado de pessoa real, e não achou. Segunda leitura: 5 de 5.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 49>` (ache com `git log --merges --grep "pedido 49"`):22 files changed, 585 insertions(+), 62 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
