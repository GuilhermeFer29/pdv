# Base do site, presa ao DESIGN.md

## Por quê
Toda tela seguinte precisa das cores, letras e medidas do design sem ninguém copiar valores à mão.

## Prova
| antes | depois |
| --- | --- |
| Não havia projeto do site: o teste falha por falta do projeto. | O site monta com o tema gerado do DESIGN.md; o teste confere o CSS final contra as cores do tema, recusa fonte e arquivo de fora, style no código e segundo tema. Treze quebras de propósito foram todas acusadas. |

- Teste: `frontend/tests/unidade/design.test.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: package.json, theme.css e as fontes. Nota 4 autorizado pelo dono em 28/12/2026, depois de consultado duas vezes pelo freio da fábrica; as três notas que sobraram viram exigência do próximo pedido do site, que confere no navegador a cor e a fonte de cada elemento.

## Nota da revisão
4 de 5, depois de 4 rodada(s), por um modelo diferente, em chat novo. Quatro leituras, todas 4 de 5. As notas das três primeiras foram resolvidas (cor escrita à mão, teste por lista de proibições trocado por conferência do CSS final, style proibido). Sobraram três da quarta: arquivo .svg colorido importado, desenho colorido direto no index.html e fonte chamada pelo nome, como a classe font-mono.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 02>` (ache com `git log --merges --grep "pedido 02"`):15 files changed, 4176 insertions(+)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
