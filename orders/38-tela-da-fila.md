# Order: tela da fila, com o pedido aberto e o cancelamento

Who hurts: o atendente, que grita para saber se ficou pronto, procura no caderno o endereço da entrega e não tem como cancelar um pedido errado; e o dono, que precisa saber quem cancelou o quê
Now: a API tem a fila, o entregue, a correção de pagamento e o cancelamento, mas nenhuma tela mostra
Want: a tela `/fila`, dono e atendente.
1. **Abertos.** Os pedidos na ordem da API: prontos, atrasados e depois os mais antigos, com número, para quem, tipo, minutos, estado e se falta receber. Atualiza a cada 3 segundos, sem mexer no foco nem numa janela aberta. Sem conexão, diz há quanto tempo está parada, sem apagar a lista. `/fila?pedido=48` abre aquele pedido
2. **O pedido.** Tocar abre o pedido inteiro: itens com o que tirar, adicionais e observação, taxa e total; telefone e endereço na entrega; quem registrou; como foi pago, com o troco. E só as ações que cabem agora: "Pronto", "Entregue", "Receber" (a janela de pagamento), "Corrigir forma de pagamento" (a mesma janela, enquanto o caixa dele estiver aberto) e "Cancelar pedido 48". Entregar um pedido a receber pergunta antes
3. **Hoje.** Uma segunda aba mostra todos os pedidos do dia, também os entregues e os cancelados, com o motivo e quem cancelou; dá para escolher outro dia
4. **Cancelar** pede o motivo e pergunta se o lanche já foi feito, dizendo o que acontece com o estoque e com o dinheiro em cada caso. Pedido ainda não pago: o atendente cancela sozinho. Já pago: a janela diz quanto vai ser devolvido e em que forma, e pede ao atendente a senha do dono, que não fica guardada nem é oferecida para salvar; o próprio dono não precisa dela. Loja com mais de um dono: pede também o e-mail. Senha errada, espera por muitas tentativas, caixa fechado e falta de dinheiro na gaveta aparecem na janela, sem perder o motivo
5. **Duas pessoas no mesmo pedido:** a tela mostra o que aconteceu de verdade e nunca repete a ação. Resposta perdida: a tela lê o pedido de novo e diz como ele ficou
Proof: `frontend/tests/telas/fila.spec.ts` confere cada frase acima com a API simulada e o relógio parado, em 1366 × 768 e 1024 × 768, com 20 pedidos abertos, as regras do design e a foto `docs/telas/fila.png`. Uma passada com a API de verdade leva um pedido até a entrega, corrige uma forma e cancela um pago
Don't: tela da cozinha (pedido 44); editar um pedido; cancelar um item só; impressão; aviso ao cliente; conexão permanente; mudar a API, o `DESIGN.md`, o `theme.css`, o `regras.ts` ou o `factory/`
Expected risk: `high` é previsto: é a fila, o dinheiro e o cancelamento
Size: under 1,000 lines
