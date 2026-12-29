# Telas de clientes e da loja, com os acessos da equipe

## Por quê
O atendente perguntava o endereço toda vez que o mesmo cliente pedia entrega, e o dono não conseguia criar o acesso de ninguém.

## Prova
| antes | depois |
| --- | --- |
| A API tinha clientes, loja e usuários, mas nenhuma tela usava | Clientes com busca por nome ou telefone, até 5 endereços e os últimos pedidos; loja com nome, minutos de atraso e quem entra no sistema |

- Teste: `frontend/tests/telas/clientes.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. Fotos: docs/telas/clientes.png e docs/telas/loja.png. A passada com a API de verdade foi feita por quem construiu, com um banco de teste. loja.spec.ts também passa na suíte inteira (85 telas).

## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. 5 de 5 na primeira leitura: resposta perdida não duplica nem apaga, toque duplo não desativa ninguém e nenhum dado de cliente fica guardado no navegador. Notas opcionais guardadas para os ajustes finais.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 34>` (ache com `git log --merges --grep "pedido 34"`):23 files changed, 979 insertions(+), 29 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
