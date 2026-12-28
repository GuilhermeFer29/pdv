# Order: registrar um pedido

Who hurts: o atendente, que hoje anota o pedido no papel ou no WhatsApp, soma de cabeça e pode errar o valor; e o dono, que não tem nenhum registro do que foi vendido
Now: a API tem produtos, estoque e clientes, mas não existe pedido
Want: `POST /api/pedidos` registra um pedido de balcão ou de retirada, com 1 a 50 itens. Cada item: o produto, quantas unidades (de 1 a 999), as observações prontas daquele produto ("sem cebola") e uma observação livre de até 140 letras. O pedido pode ter o nome da pessoa, no balcão e na retirada. Tabelas `pedidos` e `itens_do_pedido` em `backend/app/models/pedidos.py`, com `loja_id`; regras em `services/pedidos.py`, formatos em `schemas/pedidos.py`, rotas em `routers/pedidos.py`.
1. O valor é sempre calculado na API, em centavos inteiros, com o preço do cadastro naquele instante. O pedido guarda o nome e o preço de cada item como estavam: mudar o cardápio depois não altera pedido antigo.
2. A tela manda o total que mostrou ao cliente. Se for diferente do calculado, porque o preço mudou no meio do caminho, o pedido não entra: 409, com o total certo na resposta, para o atendente avisar o cliente.
3. O pedido nasce com o preparo `na_fila` e o pagamento `a_receber`: são duas situações separadas.
4. Só entra produto vendável, ativo e da própria loja, e só observação pronta que o produto tem. Produto que não pode ser vendido é recusado dizendo qual é.
`GET /api/pedidos/{id}` devolve o pedido inteiro. Dono e atendente registram e veem; a cozinha ainda não usa estas rotas (403). Pedido de outra loja não existe para quem chama (404)
Proof: `backend/tests/test_pedidos.py` confere cada frase acima, com o preço trocado ao mesmo tempo que o pedido entra e o isolamento entre lojas
Don't: o número do dia, o reenvio do mesmo pedido e a mesa (pedido 26: até lá, o pedido enviado duas vezes entra duas vezes); adicionais, cliente do cadastro e entrega (próximo pedido: por enquanto `entrega` é recusada com 422, dizendo que precisa de cliente e endereço); baixar estoque, conferir se há estoque, fila, cozinha, cancelar, pagar, caixa, desconto e taxa (pedidos próprios); venda por peso; tela; criar migração (o pedido 22 está em construção, e a migração entra na junção)
Size: under 400 lines
