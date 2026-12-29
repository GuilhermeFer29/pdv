# Ajustes das telas

## Por quê
Num balcão com dois aparelhos, a tela apagava o que a pessoa digitava ao voltar ou recarregar, gravava por cima do que outro aparelho tinha mudado e mostrava o caixa e o relatório de antes.

## Prova
| antes | depois |
| --- | --- |
| Voltar, recarregar ou a sessão vencer apagava o que estava digitado sem dizer nada. Salvar um cadastro desfazia calado o que outra pessoa mudou. O caixa e o relatório de hoje só mudavam ao recarregar. | Voltar e recarregar perguntam antes. Se a sessão vence, a janela volta preenchida para a mesma pessoa, sem guardar senha. O cadastro que outra pessoa mudou é mostrado campo por campo, com escolha. O caixa pergunta a cada 5 s, o relatório de hoje a cada 30 s. Um teste novo (npm run test:completo) faz o dia inteiro na API de verdade, com o dedo e com o teclado. |

- Teste: `frontend/tests/telas/ajustes.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem (package.json ganhou só a linha do test:completo). Tamanho: cerca de 1.010 linhas fora a ordem, um pouco acima do limite de 1.000, por causa dos consertos da revisão. Ficou para depois: as notas h, i, j, l, m e n da ordem, em docs/ajustes-finais.md. Se a sessão vence num cancelamento, num pagamento com troco ou dividido, ou ao abrir o caixa de dentro do pagamento, o digitado ali se perde. Entre conferir e gravar um cadastro há um instante que só a API fecharia. Só foi testado no Chromium desta máquina, não num tablet.

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. Primeira leitura 4 de 5, sem impedimento: aviso falso de outra pessoa no cliente, testes perto do limite de tempo, caixa aberto por outro aparelho que trocava a janela debaixo do dedo, data de uma sangria antiga e troco escondido com a tela parada, todos corrigidos com teste; e uma frase errada do manual. Segunda leitura 5 de 5, com uma nota opcional: o aviso de tela parada fica verde quando há outro aviso aberto.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 46>` (ache com `git log --merges --grep "pedido 46"`):41 files changed, 928 insertions(+), 94 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
