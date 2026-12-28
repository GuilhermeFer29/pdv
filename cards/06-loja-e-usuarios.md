# Dados da loja e cadastro de usuários

## Por quê
O dono precisa dar acesso ao atendente e à cozinha, tirar o acesso de quem saiu e ajustar o nome da loja e o tempo de atraso.

## Prova
| antes | depois |
| --- | --- |
| Lojas e usuários só existiam gravando direto no banco; nenhuma rota conferia perfil nem filtrava por loja. Os 44 testes novos falham. | O dono vê e altera a loja, cadastra, lista e desativa usuários. Atendente e cozinha não cadastram nem listam. Uma loja não lista, não altera nem desativa nada da outra. A senha nunca volta na resposta. |

- Teste: `backend/tests/test_loja.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: muda deps.py e pyproject.toml.

## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. Revisor de segurança: 5 de 5 na primeira leitura; quebrou sete regras numa cópia (entre elas o filtro por loja) e os testes acusaram todas. Para depois: dois donos que se desativam ao mesmo tempo deixam a loja sem dono; e, sem migrações, um banco já existente não ganha a coluna minutos_atraso.

## Risco
`high: backend/app/deps.py`

## Desfazer
`git revert -m 1 <merge do pedido 06>` (ache com `git log --merges --grep "pedido 06"`):10 files changed, 397 insertions(+), 3 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
