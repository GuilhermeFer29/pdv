# Sessão que dura o dia todo e vale em todas as abas

## Por quê
Quem usa o sistema o dia todo caía sempre no começo depois de entrar, e sair numa aba deixava a outra aberta.

## Prova
| antes | depois |
| --- | --- |
| A sessão guardada nunca era conferida, e um valor estragado no navegador derrubava a página | O site confere a sessão ao abrir, volta para a tela pedida, e sair ou entrar vale para todas as abas |

- Teste: `frontend/tests/telas/sessao.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: o assunto é a sessão.

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. A primeira leitura achou um defeito: a resposta atrasada de um formulário de entrada punha de volta quem já tinha saído. Corrigido e com teste, a segunda deu 5 de 5.

## Risco
`high: frontend/src/api/acesso.ts`

## Desfazer
`git revert -m 1 <merge do pedido 24>` (ache com `git log --merges --grep "pedido 24"`):8 files changed, 222 insertions(+), 20 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
