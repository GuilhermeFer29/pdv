# Order: acertos das telas, antes de mostrar a alguém

Who hurts: quem apresenta o sistema a uma loja e esbarra em detalhes; e o atendente, que perde o que digitou quando a sessão vence ou aperta "voltar" sem querer
Now: todas as telas da fase 2 existem. As revisões deixaram notas pequenas em `docs/ajustes-finais.md`
Want:
1. **Nada digitado se perde sem aviso:** voltar do navegador ou recarregar com uma janela preenchida pergunta antes; se a sessão vence durante um salvamento, a pessoa entra de novo e a janela volta preenchida, na mesma aba e só para a mesma pessoa
2. **Dois aparelhos no mesmo cadastro:** ao salvar um produto ou cliente que outra pessoa mudou depois que a janela abriu, a tela mostra o que mudou e pergunta, em vez de desfazer calada
3. **Tudo se atualiza sozinho onde importa:** pedidos a receber no caixa, e "Hoje" no relatório
4. **Acertos de texto e de foco:** as notas de telas que ainda valem em `docs/ajustes-finais.md`, uma por uma; as resolvidas saem do arquivo
5. **O caminho inteiro, sem mouse e com o dedo:** um teste entra como dono, cadastra uma categoria e um produto, abre o caixa, vende, vê na cozinha, entrega, cancela outro, fecha o caixa e abre o relatório, contra a API de verdade com um banco de teste
Proof: `frontend/tests/telas/ajustes.spec.ts` para os itens 1 a 4 e `frontend/tests/completo/dia.spec.ts` para o item 5, com um comando próprio no `README.md`
Don't: tela nova; mudar a API; celular; mudar o `DESIGN.md`, o `theme.css`, o `regras.ts` ou o `factory/`
Expected risk: `high` é previsto: mexe em sessão, caixa e venda
Size: under 1,000 lines
