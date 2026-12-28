# Order: registrar um pedido

Who hurts: o atendente, que hoje anota o pedido no papel ou no WhatsApp, soma de cabeça e pode errar o valor; e o dono, que não tem nenhum registro do que foi vendido
Now: a API tem produtos, estoque e clientes, mas não existe pedido
Want: `POST /api/pedidos` registra um pedido de balcão ou de retirada, com 1 a 50 itens. Cada item: o produto, quantas unidades (de 1 a 999), as observações prontas daquele produto ("sem cebola") e uma observação livre de até 140 letras. O pedido pode ter o nome de quem vai buscar. Tabelas `pedidos` e `itens_do_pedido` em `backend/app/models/pedidos.py`, com `loja_id`; regras em `services/pedidos.py`, formatos em `schemas/pedidos.py`, rotas em `routers/pedidos.py`.
1. O valor é sempre calculado na API, em centavos inteiros, com o preço do cadastro naquele instante. O pedido guarda o nome e o preço de cada item como estavam: mudar o cardápio depois não altera pedido antigo.
2. A tela manda o total que mostrou ao cliente. Se for diferente do calculado, porque o preço mudou no meio do caminho, o pedido não entra: 409, com o total certo na resposta, para o atendente avisar o cliente.
3. O número do pedido é uma sequência do dia, por loja, a partir do 1. O dia é o de Brasília. Dois pedidos ao mesmo tempo nunca recebem o mesmo número nem pulam um.
4. O aparelho manda um identificador próprio para cada pedido (UUID). O mesmo pedido enviado de novo, porque a internet piscou, devolve o que já foi registrado, com 200, e não cria outro. O mesmo identificador com conteúdo diferente é recusado (409).
5. O pedido nasce com o preparo `na_fila` e o pagamento `a_receber`: são duas situações separadas.
6. Só entra produto vendável, ativo e da própria loja, e só observação pronta que o produto tem. Produto que não pode ser vendido é recusado dizendo qual é.
7. No balcão, o atendente pode escrever o nome da pessoa e a mesa (`mesa`, de 1 a 20 letras, como "4" ou "Varanda 2"), e os dois podem faltar. Na retirada só cabe o nome: com mesa, o pedido é recusado (422), dizendo que mesa é só para pedido de balcão. A mesa fica guardada, volta nas respostas e conta para dizer se um pedido repetido é igual ou diferente.
`GET /api/pedidos/{id}` devolve o pedido inteiro. Dono e atendente registram e veem; a cozinha ainda não usa estas rotas (403). Pedido de outra loja não existe para quem chama (404)
Proof: `backend/tests/test_pedidos.py` confere cada frase acima, com o relógio perto da meia-noite de Brasília, dez pedidos ao mesmo tempo, o mesmo pedido enviado duas vezes ao mesmo tempo, o nome e a mesa no balcão e na retirada, e o isolamento entre lojas
Don't: adicionais, cliente do cadastro e entrega (próximo pedido: por enquanto `entrega` é recusada com 422, dizendo que precisa de cliente e endereço); baixar estoque, conferir se há estoque, fila, cozinha, cancelar, pagar, caixa, desconto e taxa (pedidos próprios); venda por peso; tela; criar migração (o pedido 22 está em construção, e a migração entra na junção)
Size: under 400 lines
