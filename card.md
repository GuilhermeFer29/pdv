# <Título que faz sentido para quem usa o sistema>

## Por quê
<Uma frase: qual problema este pedido resolve.>

## Prova
| antes | depois |
| --- | --- |
| <resultado antes> | <resultado depois> |

- Teste: `<arquivo>` (`PROVED: red before, green after`)
- Capturas (se for tela): `docs/telas/<arquivo>.png`

## Nota da revisão
<X de 5, depois de Y rodada(s), por um modelo diferente, em chat novo>

## Risco
`<saída de git show construcao:factory/risk.py | python3 ->`

## Desfazer
`git revert -m 1 <sha do merge>`: <N> arquivos, <M> linhas

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
