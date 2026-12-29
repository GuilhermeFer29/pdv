# Um dia de 100 pedidos fecha no centavo, e os acertos da API

## Por quê
O dono vai confiar o dinheiro e o estoque a este sistema, e precisava ver um dia cheio fechar sem diferença antes disso. E o atendente procurava "Água" na lista e a achava depois de "Zebra".

## Prova
| antes | depois |
| --- | --- |
| Cada regra tinha o seu teste, mas nenhum juntava tudo num dia. As listas separavam maiúscula e acento, e um erro do banco escrevia nome e telefone de cliente no registro da API | 100 pedidos, até cinco ao mesmo tempo, com troco, divisão, correção, cancelamento, sangria e perda: diferença zero no caixa, no estoque e no relatório, por contas feitas de fora. Listas como no dicionário, e o registro da API sem dado de cliente |

- Teste: `backend/tests/test_dia_simulado.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: pagamento, estoque, sessão e os ajudantes dos testes. Tamanho: 955 linhas, acima das 900 da ordem, por causa dos testes que a revisão pediu. Uma rodada da prova falhou em duas telas da fila por tempo, com a máquina cheia; repetida no mesmo commit, passou inteira

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. Primeira leitura: 3 de 5. O dia simulado não acusava um centavo a mais em dois totais do relatório, e o registro culpava um dado errado quando a conexão caía: os dois foram corrigidos, e a segunda leitura quebrou de propósito e confirmou. O terceiro ponto, o registro do próprio PostgreSQL na loja instalada, que guarda o telefone repetido, foi levado ao dono, que mandou corrigir em 29/12/2026: entra no pedido 49, com teste numa instalação de verdade.

## Risco
`high: backend/app/config.py`

## Desfazer
`git revert -m 1 <merge do pedido 45>` (ache com `git log --merges --grep "pedido 45"`):35 files changed, 893 insertions(+), 62 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
