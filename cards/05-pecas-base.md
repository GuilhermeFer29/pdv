# Primeiras peças de tela e conferência do design no navegador

## Por quê
Atendente e dono ainda não tinham nenhuma peça de tela, e o teste do design não olhava o que aparece de fato no navegador.

## Prova
| antes | depois |
| --- | --- |
| O site mostrava só o nome do sistema; não havia teste de tela. | Botão, selo, campo e cartão iguais ao DESIGN.md, numa galeria em /galeria. Toda tela agora é conferida no navegador: toque de 48 px, texto de 14 px, só as duas fontes, toda cor dentro do tema e acessibilidade. Foto em docs/telas/galeria.png. |

- Teste: `frontend/tests/telas/galeria.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: muda package.json e troca a foto da galeria. Responde às três notas que ficaram do pedido 02: imagem em src/ e desenho no index.html são recusados, e cor e fonte de cada elemento são conferidas no navegador.

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. Rodada 1: 4 de 5 (cor do texto de exemplo do campo fora do tema, erro do campo não era anunciado, regra de toque ignorava outros tipos de botão, galeria conferia pouco). Rodada 2: 5 de 5; o revisor quebrou cada ponto e os testes acusaram. Opcional para depois: conferir a letra do título do cartão e do rótulo do campo; um aria-describedby passado de fora desligaria o texto de erro.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 05>` (ache com `git log --merges --grep "pedido 05"`):15 files changed, 504 insertions(+), 5 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
