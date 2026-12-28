# Cadastro de clientes com endereços

## Por quê
O atendente perguntava de novo o nome e o endereço de quem já pediu dezenas de vezes pelo WhatsApp.

## Prova
| antes | depois |
| --- | --- |
| Não havia cadastro de cliente. | Dono e atendente cadastram, alteram e acham clientes por pedaço do telefone ou do nome, sem diferenciar acento. O telefone entra de qualquer jeito e fica guardado só com DDD e número; incompleto é recusado com a mensagem que diz o que falta. A cozinha não vê clientes, e uma loja não vê os da outra. |

- Teste: `backend/tests/test_clientes.py` (`PROVED: red before, green after`)
- Quarta leitura autorizada: autorizado pelo dono em 28/12/2026, depois do freio de três rodadas.

## Nota da revisão
5 de 5, depois de 4 rodada(s), por um modelo diferente, em chat novo. Revisor de segurança. Rodadas 1 e 2: 4 de 5; telefone com um algarismo a menos virava telefone de outra cidade ou passava como fixo. Rodada 3: 2 de 5; um cliente de exemplo dos testes tinha telefone que a regra nova recusa. Confirmação: 5 de 5. Para depois: a busca põe nome e telefone no endereço, que o registro de acesso do servidor guarda; duas trocas cruzadas de telefone ao mesmo tempo podem dar erro 500.

## Risco
`medium: normal code`

## Desfazer
`git revert -m 1 <merge do pedido 16>` (ache com `git log --merges --grep "pedido 16"`):9 files changed, 379 insertions(+), 3 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
