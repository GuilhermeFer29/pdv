# Senhas embaralhadas e sessão assinada

## Por quê
O pedido de entrar no sistema precisa guardar senha sem que ninguém consiga ler e reconhecer quem já entrou.

## Prova
| antes | depois |
| --- | --- |
| Não havia nada de senha nem de sessão: o teste nem carrega. | Senha guardada com Argon2id; sessão assinada vale 12 horas; sessão falsa, vencida ou sem assinatura é recusada; a API não sobe sem segredo de 32 caracteres; os testes recusam banco que não é de teste. |

- Teste: `backend/tests/test_seguranca.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: muda config.py e pyproject.toml e cria security.py.

## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. Revisor de segurança: 5 de 5 na primeira leitura. Notas não bloqueantes: o segredo aceita 32 espaços; o teste não pega alguém liberando HS384 ou HS512.

## Risco
`high: backend/app/config.py`

## Desfazer
`git revert -m 1 <merge do pedido 03>` (ache com `git log --merges --grep "pedido 03"`):8 files changed, 315 insertions(+), 2 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
