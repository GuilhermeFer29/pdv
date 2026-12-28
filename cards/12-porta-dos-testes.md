# Cada cópia do código testa as telas na sua própria porta

## Por quê
Os testes de tela de todas as estações usavam a porta 5174: a segunda a rodar falhava com porta em uso, sem ter nada errado.

## Prova
| antes | depois |
| --- | --- |
| Porta fixa 5174 para todas as cópias; o teste novo falha por falta do cálculo da porta. | A porta sai do caminho da pasta: a mesma pasta repete a porta, pastas diferentes têm portas diferentes, sempre entre 5200 e 5899. |

- Teste: `frontend/tests/unidade/porta.test.ts` (`PROVED: red before, green after`)


## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. 5 de 5 na primeira leitura. Notas: com dez pastas, a chance de duas caírem na mesma porta é de uns 6%; nesse caso a segunda falha avisando que a porta está em uso.

## Risco
`medium: normal code`

## Desfazer
`git revert -m 1 <merge do pedido 12>` (ache com `git log --merges --grep "pedido 12"`):4 files changed, 56 insertions(+), 2 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
