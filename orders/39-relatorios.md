# Order: relatório do dia, com quanto se ganhou

Who hurts: o dono, que no fim do dia não sabe quanto vendeu, o que mais saiu nem quanto sobrou, e soma papel no fim do mês
Now: pedidos, pagamentos, estoque e caixa estão guardados, mas nada os junta. O pedido não guarda o custo do produto, e um custo trocado hoje mudaria a conta de ontem
Want: `GET /api/relatorios?de=&ate=` e a tela `/relatorios`, só para o dono. "Hoje", "Ontem", "7 dias", "Este mês" ou duas datas escolhidas, sempre no dia de Brasília e com no máximo 366 dias.
1. **O resumo:** quanto foi vendido, quantos pedidos, o valor médio por pedido, quanto ainda falta receber e quanto foi cancelado. Vendido é o pedido não cancelado, pago ou não, no dia em que entrou
2. **Como pagaram:** o total de cada forma, do que foi recebido e não devolvido no período
3. **O que saiu:** os produtos, por quantidade e por valor, e os adicionais; por tipo de pedido; e por hora do dia, para ver o pico
4. **Quanto ganhou:** valor vendido menos o custo dos produtos. Para isso, o item do pedido passa a guardar o custo do cadastro como estava, sem nunca aparecer para outro perfil. Produto sem custo fica fora dessa conta, e a tela diz quantos são e quais, e que o custo cadastrado vale para as vendas seguintes. A taxa de entrega está no vendido e aparece numa linha própria, mas também fica fora do ganho, porque costuma ir para quem entrega, e a tela diz isso; produtos, adicionais e taxas somam o vendido
5. **O que se perdeu:** as perdas do estoque por produto, com o motivo, e os cancelamentos, com o motivo e quem cancelou
As contas são feitas no banco, em centavos inteiros, com um número fixo de consultas. A soma por forma bate com a dos caixas fechados no mesmo período. Dia sem venda diz isso, sem parecer erro. Uma migração, que deixa o custo dos itens antigos vazio
Proof: `backend/tests/test_relatorios.py` monta três dias de exemplo, com os três tipos, as quatro formas, correção, cancelamento pago e não pago, perda e virada da meia-noite, e compara com contas escritas à mão; confere o custo trocado depois, os perfis e duas lojas. `frontend/tests/telas/relatorios.spec.ts` confere a tela, com as regras do design e a foto `docs/telas/relatorios.png`
Don't: gráfico com biblioteca; exportar planilha; comparar com o período anterior; imposto; salário, aluguel e outras contas da loja; mudar o `DESIGN.md`, o `theme.css`, o `regras.ts` ou o `factory/`
Expected risk: `high` é previsto: relatório, pedido e migração
Size: under 1,000 lines
