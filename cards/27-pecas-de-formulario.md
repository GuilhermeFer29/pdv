# Peças prontas para as telas de cadastro

## Por quê
O dono ainda não tem onde cadastrar nada, e cada tela faria do seu jeito a escolha, o aviso e a página.

## Prova
| antes | depois |
| --- | --- |
| A galeria tinha campo, janela, tabela e menu soltos, sem escolha com erro, aviso nem molde de tela | Quatro peças novas: escolha com rótulo e erro, linha de categorias que rola, aviso em três tons e o molde da página, que carrega, falha e tenta de novo |

- Teste: `frontend/tests/telas/pecas-de-formulario.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. Fotos: docs/telas/galeria.png

## Nota da revisão
5 de 5, depois de 3 rodada(s), por um modelo diferente, em chat novo. A primeira leitura achou dois defeitos (a página não ocupava a largura ao lado do menu, e o aviso se perdia ao buscar os dados), a segunda achou um (o aviso de falha fora da vista num cadastro comprido). Todos corrigidos e com teste.

## Risco
`medium: normal code`

## Desfazer
`git revert -m 1 <merge do pedido 27>` (ache com `git log --merges --grep "pedido 27"`):9 files changed, 528 insertions(+)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
