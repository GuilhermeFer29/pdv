# Order: quantos de cada produto ainda dá para vender

Who hurts: o atendente, que aceita o pedido de um x-bacon e só na chapa descobre que o bacon acabou; e o dono, que na primeira semana ainda não lançou o estoque de tudo e mesmo assim precisa vender
Now: o estoque tem saldo por produto, mas a lista de produtos não diz quanto dá para vender. Um produto que nunca teve movimento aparece como esgotado no saldo. E um produto com estoque lançado pode trocar de unidade (5 kg viram 5 g) ou virar composto (o saldo some da lista)
Want: três regras, as duas últimas decididas pelo dono em 28/12/2026.
1. `GET /api/produtos` ganha `disponivel` e `situacao`. Produto por unidade: `disponivel` é o saldo em unidades inteiras, sem ficar abaixo de zero. Composto: quantos dá para montar com o ingrediente que acabar primeiro. `situacao`: `esgotado` quando `disponivel` é zero; `acabando` quando o saldo do produto, ou de algum ingrediente da receita, está no mínimo ou abaixo; senão `ok`. O adicional não entra na conta. A lista continua com um número fixo de consultas, tenha a loja um produto ou mil
2. Produto que nunca teve movimento não é controlado: vende sem limite. Em `GET /api/produtos`, `disponivel` é nulo e a situação é `ok`; em `GET /api/estoque/saldos`, a situação é `sem_contagem`. Num composto, o ingrediente sem movimento não limita; se nenhum tem movimento, `disponivel` é nulo. A partir do primeiro movimento, mesmo uma contagem com zero, o produto passa a ser controlado
3. Produto que já teve movimento não troca de unidade nem vira composto: 422, com a mensagem dizendo para cadastrar um produto novo e desativar este. Alterar o resto continua livre, e um lançamento feito ao mesmo tempo que a troca não escapa da regra
Os testes do pedido 15 que esperavam `esgotado` para um produto sem nenhum movimento passam a esperar `sem_contagem`, por essa decisão do dono, e os do cadastro de produto passam a comparar também os dois campos novos. Nenhum deles confere menos do que antes
Proof: `backend/tests/test_disponivel.py` monta a lanchonete pequena e confere cada frase acima, o isolamento entre lojas e o número de consultas
Don't: baixar estoque por venda (fase 2); bloquear a venda (a tela decide com o que a API responde); mudar a regra do saldo como soma do livro; tela
Expected risk: `high` é previsto: as expectativas citadas acima mudam em testes que já existem, e o classificador marca toda linha de teste trocada
Size: under 380 lines
