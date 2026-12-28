# Limite de senhas erradas na entrada

## Por quê
Um programa podia testar senhas sem parar até acertar a de alguém da loja, e ver ou mudar tudo.

## Prova
| antes | depois |
| --- | --- |
| A entrada aceitava qualquer número de tentativas: 16 dos 17 testes novos falham. | Depois de 5 senhas erradas em 15 minutos para o mesmo e-mail, a entrada espera e diz em quantos minutos tentar de novo. E-mail sem cadastro recebe as mesmas respostas. Quem já está dentro continua. A conta fica no banco e guarda um resumo do e-mail, nunca o que foi digitado. |

- Teste: `backend/tests/test_tentativas.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: muda services/auth.py.

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. Revisor de segurança. Rodada 1: 4 de 5; nenhum defeito no código, mas faltava escrever o custo. Mediu que a resposta não revela quem tem cadastro e, sem a trava, os 4 testes de tentativas simultâneas falharam. Rodada 2: 5 de 5. Custo conhecido: quem souber o e-mail de alguém consegue impedir uma entrada nova dessa pessoa errando a senha de propósito a cada três minutos; quem já entrou segue dentro por até 12 horas. Uma enxurrada no mesmo e-mail atrasa os outros em até 1,5 segundo.

## Risco
`high: backend/app/services/auth.py`

## Desfazer
`git revert -m 1 <merge do pedido 18>` (ache com `git log --merges --grep "pedido 18"`):5 files changed, 245 insertions(+), 6 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
