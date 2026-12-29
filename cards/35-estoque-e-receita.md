# Estoque por categoria, e receita e adicionais no cadastro do produto

## Por quê
O dono não via o que estava acabando nem conseguia lançar a compra do dia, e só cobrava o bacon extra se alguém o cadastrasse chamando a API na mão.

## Prova
| antes | depois |
| --- | --- |
| A API tinha o livro do estoque, a receita e os adicionais, mas nenhuma tela os lançava nem editava | Estoque numa seção por categoria, com filtro e aviso do que acaba; entrada, perda e contagem com a previsão antes de gravar; receita e adicionais na janela do produto |

- Teste: `frontend/tests/telas/estoque.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. Foto: docs/telas/estoque.png. receita.spec.ts também passa na suíte inteira. A passada com a API de verdade foi feita por quem construiu, antes da correção, com um banco de teste.

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. A primeira leitura deu 4 de 5: o ingrediente escrito na busca e não escolhido se perdia calado, e o adicional nunca baixaria estoque. Corrigido e com teste, a segunda deu 5 de 5.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 35>` (ache com `git log --merges --grep "pedido 35"`):29 files changed, 910 insertions(+), 99 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
