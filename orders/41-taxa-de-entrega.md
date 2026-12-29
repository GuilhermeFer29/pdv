# Order: taxa de entrega digitada em cada pedido

Who hurts: o atendente, que cobra uma taxa diferente para cada bairro e hoje não tem onde pôr esse valor no pedido
Now: o total do pedido é só a soma dos itens; numa entrega com taxa, o dinheiro recebido não bateria com o pedido
Want: decisão do dono em 29/12/2026: a entrega tem taxa variada, escrita na hora pelo atendente, e o atendente não dá desconto. `POST /api/pedidos` aceita `taxa_de_entrega_centavos`, inteiro de 0 a R$ 999,99, só no tipo `entrega`; em balcão ou retirada, uma taxa é recusada (422). O total passa a ser os itens mais a taxa: é ele que a tela confere, que volta no 409 e que se paga, se devolve e se mostra na fila. Sem o campo, a taxa é zero, e o resumo de um pedido antigo continua o mesmo. As respostas do pedido dizem a taxa. Uma migração: os pedidos que já existem ficam com taxa zero. O `PLANO.md` ganha as decisões do dono de 28 e 29/12/2026 e a lista atualizada do que falta
Proof: `backend/tests/test_venda.py` confere cada frase acima, com o total sem a taxa recusado, os limites, o reenvio e o pagamento do total com a taxa
Don't: tela (vem na venda); taxa por bairro ou valor padrão da loja; desconto; pagar o entregador
Expected risk: `high` é previsto: mexe em dinheiro, pedido e migração, e linhas de testes que comparam a resposta inteira mudam
Size: under 200 lines
