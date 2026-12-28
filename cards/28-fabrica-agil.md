# Menos etapas até o sistema pronto

## Por quê
Faltavam cerca de 36 etapas, e duas já prontas foram divididas só pelo limite de 400 linhas, com prova e revisão em dobro.

## Prova
| antes | depois |
| --- | --- |
| Limite de 400 linhas, 5 de 5 em tudo e testes um conjunto depois do outro | Etapas de até 1.000 linhas com regra e tela juntas; 5 de 5 no que é risco alto e uma leitura no resto; os três conjuntos de testes ao mesmo tempo |

- Teste: `prova manual, descrita abaixo`
- Risco alto previsto na ordem: muda a própria fábrica, com autorização do dono em 28/12/2026. prova manual: o classificador comparado antes e depois com linhas montadas; o prove.sh rodado com tudo certo, com falha em cada conjunto e interrompido no meio, sem deixar nada rodando nem prova válida.

## Nota da revisão
5 de 5, depois de 3 rodada(s), por um modelo diferente, em chat novo. Leituras 3, 4 e 4 de 5. A primeira achou que telas com nome em maiúscula escapavam do risco alto; a segunda, que dinheiro, venda e cozinha também escapavam; a terceira deixou só uma linha trocada na lista de ajustes e declarou 5 de 5 com ela corrigida, o que foi feito.

## Risco
`high: factory/prove.sh`

## Desfazer
`git revert -m 1 <merge do pedido 28>` (ache com `git log --merges --grep "pedido 28"`):7 files changed, 136 insertions(+), 22 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
