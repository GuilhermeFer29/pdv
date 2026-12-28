# Uma rodada de testes por vez em cada banco de teste

## Por quê
Duas estações rodando os testes da API ao mesmo tempo apagavam as tabelas de teste uma da outra, e um teste falhava sem ter nada errado.

## Prova
| antes | depois |
| --- | --- |
| Quatro rodadas ao mesmo tempo: as quatro falham. O teste novo consegue pegar a trava, porque ninguém a segura. | Quatro rodadas ao mesmo tempo: as quatro passam, uma esperando a outra. O teste novo não consegue a trava do mesmo banco e consegue a de outro nome. |

- Teste: `backend/tests/test_banco_de_teste.py` (`PROVED: red before, green after`)


## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. 5 de 5 na primeira leitura. O revisor rodou duas rodadas completas ao mesmo tempo e as duas passaram. Nota: uma estação aberta antes deste pedido ainda não pega a trava, até receber a linha.

## Risco
`medium: normal code`

## Desfazer
`git revert -m 1 <merge do pedido 08>` (ache com `git log --merges --grep "pedido 08"`):3 files changed, 36 insertions(+)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
