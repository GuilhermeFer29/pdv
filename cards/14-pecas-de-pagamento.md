# Peças de pagamento: valor grande, teclado numérico e janela

## Por quê
O atendente recebe mais de cem pagamentos por dia e precisa digitar um valor e confirmar sem errar; pagamento e caixa precisam dessas peças prontas.

## Prova
| antes | depois |
| --- | --- |
| Não havia como mostrar um valor em destaque, digitar um valor na tela de toque nem abrir uma janela por cima da tela. | Valor em destaque, teclado de 0 a 9 com 00 e apagar, e janela com foco preso, Esc e botão de fechar, iguais ao DESIGN.md. O teclado só entrega centavos inteiros, até R$ 999.999,99. Quem usa a janela manda: se recusar o fechamento, ela volta. |

- Teste: `frontend/tests/telas/pecas-de-pagamento.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: a foto da galeria muda e conta como arquivo grande. regras.ts passou a ler cor do tema com transparência; cor de fora do tema continua recusada.

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. Rodada 1: 4 de 5; a janela sumia e não abria mais quando a tela recusava o fechamento. Rodada 2: 5 de 5; o revisor tirou a correção e só o teste novo falhou. Para a tela de pagamento: Enter repete a tecla em foco, e a janela deve ficar na tela mudando só o open.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 14>` (ache com `git log --merges --grep "pedido 14"`):9 files changed, 377 insertions(+), 3 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
