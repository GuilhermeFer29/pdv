# Order: um dia de 100 pedidos fecha sem diferença, e os acertos da API

Who hurts: o dono, que vai confiar o dinheiro e o estoque a este sistema, e precisa ver um dia cheio fechar no centavo antes disso; e o atendente, que procura "Água" na lista e a encontra depois de "Zebra"
Now: cada regra tem o seu teste, mas nenhum junta tudo num dia. As revisões deixaram notas pequenas sobre a API em `docs/ajustes-finais.md`
Want: duas coisas.
1. **O dia simulado.** `backend/tests/test_dia_simulado.py` abre o caixa e faz 100 pedidos pela API, dos três tipos, com sorteio de semente fixa: adicionais, taxas, pagamento na hora, depois, dividido e com troco, forma corrigida, cancelamentos pagos e não pagos com o lanche feito e não feito, sangria, suprimento, entradas, perdas e contagem, com até cinco pedidos ao mesmo tempo. No fim, contas feitas por fora, a partir do que foi enviado: a diferença do caixa é zero, o saldo de cada produto é o esperado, o relatório do dia bate com o caixa e com os pedidos, a fila está vazia e nenhum número do dia falta ou se repete. É o "pronto quando" da fase 2
2. **Os acertos:**
   - as listas ordenam como no dicionário: "Água" antes de "Batata", sem diferenciar maiúscula nem acento (produtos, categorias, clientes, pessoas e ingredientes)
   - o registro de acesso da API não guarda o que vem depois do `?` no endereço, e um erro do banco não registra os dados enviados: ali há nome e telefone de cliente
   - uma loja nunca fica sem dono ativo, também com dois donos se desativando ao mesmo tempo
   - os movimentos do estoque dizem o número do pedido, para a tela escrever "Venda, pedido 12"
   - corrigir a forma de um pagamento que já está assim responde 200, mesmo com o caixa fechado; receber de outra forma um pedido cancelado diz que ele foi cancelado, sem mandar corrigir; um movimento de caixa repetido com outro conteúdo diz que o primeiro já está gravado
   - `?dia=` que não é uma data é recusado (422); o segredo das sessões só com espaços é recusado; o algoritmo da assinatura tem teste
   - `scripts.semear` com o banco fora do ar ou sem as tabelas diz o que fazer, numa frase
   - os testes criam o banco deles a partir do banco `postgres`, e não do `pdv`, que é do dono
   - dois adicionais antigos de mesmo nome: vale sempre o primeiro
As notas resolvidas saem de `docs/ajustes-finais.md`, e as que sobraram das revisões entram nele
Proof: `backend/tests/test_dia_simulado.py` e um teste para cada acerto, no arquivo do assunto. Os testes que já existem não conferem menos do que antes
Don't: tela; mudar regra de preço, total, caixa ou estoque; tabela nova; guardar histórico de quem mudou o cadastro
Expected risk: `high` é previsto: mexe em pagamento, estoque, sessão e nos ajudantes dos testes
Size: under 900 lines
