# Menu e tela de produtos, separados por categoria

## Por quê
O dono entrava no sistema e não encontrava onde cadastrar o que vende.

## Prova
| antes | depois |
| --- | --- |
| Depois de entrar, só o nome da loja e o botão Sair | Menu por perfil e a tela de produtos com uma seção por categoria, cadastro e edição de produto e categoria, preço de custo, código de barras e estoque só onde se controla |

- Teste: `frontend/tests/telas/produtos.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. Foto: docs/telas/produtos.png. A linha de sessao.spec.ts que mudou de /fila para / segue a regra nova: sair em qualquer aba conta como sair pelo botão.

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. A primeira leitura deu 3 de 5 e achou dois defeitos: reabrir um produto logo depois de salvar desfazia a mudança, e o leitor de código gravava os números no nome. Corrigidos e com teste, a segunda deu 5 de 5. Notas opcionais guardadas para os ajustes finais.

## Risco
`high: cards/23-pedido.md`

## Desfazer
`git revert -m 1 <merge do pedido 30>` (ache com `git log --merges --grep "pedido 30"`):24 files changed, 960 insertions(+), 38 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
