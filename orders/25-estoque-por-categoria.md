# Order: cada categoria diz se controla estoque

Who hurts: o dono da lanchonete: ele controla o estoque das bebidas, que compra e vende por unidade, e não o dos lanches e das porções. Hoje o sistema trata todo produto por unidade como se tivesse prateleira, e mostra quantos lanches "dá para vender", um número que ele não quer ver
Now: `controla_estoque` depende só do tipo do produto (unidade ou composto), e a conta de quantos dá para vender vale para todos
Want: decisão do dono em 28/12/2026. A categoria ganha `controla_estoque` (sim ou não), que vem sempre no `POST` e no `PUT /api/categorias` e aparece no `GET`.
1. Produto de categoria que não controla estoque vende sem limite, seja por unidade ou composto: em `/api/produtos`, `controla_estoque` é falso, `disponivel` é nulo e `situacao` é `ok`, mesmo que exista movimento antigo ou que um ingrediente tenha acabado.
2. Esse produto não aparece em `GET /api/estoque/saldos`, e lançar entrada, perda ou contagem nele é recusado (422), com a mensagem dizendo que a categoria não controla estoque.
3. Como ingrediente de um composto, ele também não limita nem avisa.
4. Produto de categoria que controla, ou sem categoria, continua exatamente como hoje.
5. O dono pode ligar e desligar quando quiser. O livro de movimentos não é tocado: ao ligar de novo, o saldo é o de antes. Um lançamento feito ao mesmo tempo que o desligamento não deixa nada pela metade.
6. `GET /api/estoque/saldos` passa a dizer a categoria de cada produto (`categoria_id`), para a tela separar por categoria.
Os testes que já existem passam a mandar `controla_estoque` ligado nas categorias e a comparar os campos novos. Nenhum confere menos do que antes
Proof: `backend/tests/test_estoque_por_categoria.py` confere cada frase acima, os três perfis e o isolamento entre lojas, com um número fixo de consultas nas listas
Don't: tirar a receita, o produto composto ou os adicionais (outra loja pode querer controlar ingrediente); baixar estoque por venda; tela; criar migração (o pedido 22 está em construção, e a migração entra na junção)
Expected risk: `high` é previsto: linhas de testes que já existem mudam, e o classificador marca toda linha de teste trocada
Size: under 380 lines
