# Senha nova, para quem esqueceu e para quem quer trocar

## Por quê
O atendente que esquecia a senha ficava sem trabalhar, porque ninguém conseguia criar outra, e o dono não conseguia trocar a própria.

## Prova
| antes | depois |
| --- | --- |
| A senha só existia na criação da pessoa. Quem era desativado não voltava, e o comando da loja de exemplo ignorava a senha escrita no .env | O dono cria uma senha nova para qualquer pessoa, troca a própria e reativa quem saiu, na tela da loja. Quem estava dentro com a senha antiga entra de novo. O dono que esqueceu usa um comando no computador do sistema, testado também numa instalação com Docker |

- Teste: `backend/tests/test_senhas.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: senha, sessão e migração. Tamanho: cerca de 940 linhas, acima das 800 da ordem, pelos testes da brecha. Fora do que a ordem citava: frontend/tests/telas/ajustes.spec.ts, do pedido 46, que falhava às vezes com a máquina cheia e barrou uma prova. O relógio do teste cancelava a própria pergunta da meia-noite; agora ele anda em passos curtos, passou 60 de 60 e continua acusando o defeito

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. Primeira leitura: 4 de 5, com uma brecha real: o dono que estava sendo desativado conseguia se reativar, ou trocar a senha do outro dono, com um pedido enviado no mesmo instante (20 de 20 tentativas). Agora quem pede é conferido de novo antes de gravar, também no cadastro de pessoas. Segunda leitura: 0 de 20, e 5 de 5. Uma terceira leitura, só do teste abaixo, confirmou que ele não confere menos.

## Risco
`high: backend/app/config.py`

## Desfazer
`git revert -m 1 <merge do pedido 42>` (ache com `git log --merges --grep "pedido 42"`):36 files changed, 871 insertions(+), 86 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
