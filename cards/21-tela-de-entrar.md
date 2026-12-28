# Entrar e sair do sistema pelo navegador

## Por quê
A API já sabia conferir e-mail e senha, mas não havia tela: ninguém entrava no sistema.

## Prova
| antes | depois |
| --- | --- |
| O site só mostrava a galeria de peças | Quem tem cadastro entra com e-mail e senha e sai pelo botão; senha errada, muitas tentativas, falta de conexão e sessão vencida têm cada uma a sua frase |

- Teste: `frontend/tests/telas/entrar.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: arquivos de sessão e a foto da tela.

## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. 5 de 5 na primeira leitura: 23 endereços maliciosos testados em `voltar`, nenhum saiu do site; cada regra quebrada numa cópia fez um teste falhar. Para a etapa do menu: levar o foco ao título depois de entrar. Para depois: a chamada não tem tempo limite.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 21>` (ache com `git log --merges --grep "pedido 21"`):11 files changed, 388 insertions(+), 5 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
