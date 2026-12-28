# Texto estragado é recusado em qualquer campo

## Por quê
Um texto estragado guardado numa lista, como um botão de observação do produto, derrubava a listagem inteira da loja. Achado na revisão do pedido 09.

## Prova
| antes | depois |
| --- | --- |
| Meio par de caracteres dentro de uma lista era aceito e guardado: quatro testes novos falham. | O texto que não pode ser escrito em UTF-8 é recusado em campo solto, item de lista e valor de dicionário. Acento, emoji e outros alfabetos continuam aceitos. |

- Teste: `backend/tests/test_texto.py` (`PROVED: red before, green after`)


## Nota da revisão
5 de 5, depois de 1 rodada(s), por um modelo diferente, em chat novo. 5 de 5 na primeira leitura. O revisor conferiu por uma chamada real à API e trocou a conferência antiga de volta para ver os quatro testes falharem.

## Risco
`medium: normal code`

## Desfazer
`git revert -m 1 <merge do pedido 11>` (ache com `git log --merges --grep "pedido 11"`):3 files changed, 47 insertions(+)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
