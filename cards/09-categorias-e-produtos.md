# Categorias e produtos vendidos por unidade

## Por quê
O dono precisa cadastrar o que vende, com preço, e o atendente precisa da lista de produtos para vender.

## Prova
| antes | depois |
| --- | --- |
| Não havia cadastro de produto nem de categoria: os 100 testes novos nem carregam. | O dono cadastra e altera categorias e produtos; qualquer perfil vê a lista da própria loja. Preço em centavos inteiros, unidade, estoque mínimo, botões de observação e campos fiscais com formato conferido. Uma loja não vê nem altera nada da outra. |

- Teste: `backend/tests/test_produtos.py` (`PROVED: red before, green after`)


## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. Revisor de segurança. Rodada 1: 3 de 5; um botão de observação com texto estragado era guardado e derrubava a lista de produtos da loja (corrigido na raiz pelo pedido 11). Rodada 2: 5 de 5; tentou texto estragado em todos os campos das duas rotas e tirou a correção numa cópia para ver o teste falhar. Para depois: as listas ordenam pela ordem dos bytes, então Água aparece depois de Zebra.

## Risco
`medium: normal code`

## Desfazer
`git revert -m 1 <merge do pedido 09>` (ache com `git log --merges --grep "pedido 09"`):11 files changed, 387 insertions(+), 12 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
