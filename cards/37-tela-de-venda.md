# Tela de venda, no balcão e na retirada

## Por quê
O atendente, sozinho no balcão e no WhatsApp ao mesmo tempo, perdia a fila de vista enquanto anotava, e escrevia cada pedido duas vezes.

## Prova
| antes | depois |
| --- | --- |
| A API registrava o pedido e o recebia, mas não existia onde montar um pedido | Um lanche em três toques: produto, Receber e a forma; busca, leitor de código, tirar e acrescentar, nome e mesa, receber depois, e a fila sempre à vista. Queda de internet nunca repete nem perde um pedido |

- Teste: `frontend/tests/telas/venda.spec.ts` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. Fotos: docs/telas/venda.png e venda-tablet.png. Tamanho: 1.169 linhas, acima do limite de 1.000 por causa das duas correções do envio; quem coordenou autorizou passar em vez de apertar o código, e o dono foi avisado. Arquivo que a ordem não cita: frontend/playwright.config.ts, com uma opção do navegador para as fotos saírem sempre iguais. Com a API de verdade: balcão com adicional pago em Pix, retirada com código digitado na velocidade do leitor, estoque de 45 para 42 e de 5 para 4, duas quedas de internet com um pedido e um pagamento só, e troca de pessoa no meio do envio. Leitor de código físico não foi testado.

## Nota da revisão
5 de 5, depois de 3 rodada(s), por um modelo diferente, em chat novo. A primeira leitura deu 3 de 5: a resposta de um pedido antigo apagava o pedido que estava na tela. A segunda deu 4: quem saía do sistema durante o envio não ficava sabendo da recusa. Tudo corrigido e com teste, a terceira deu 5 de 5. Notas opcionais guardadas para os ajustes finais.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 37>` (ache com `git log --merges --grep "pedido 37"`):34 files changed, 1159 insertions(+), 26 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
