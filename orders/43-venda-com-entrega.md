# Order: venda com cliente, entrega e volta da venda interrompida

Who hurts: o atendente, que copia o endereço da conversa do WhatsApp e esquece de cobrar a taxa; o cliente de sempre, que repete tudo a cada pedido; e quem perde um pedido grande porque a luz caiu ou a página recarregou
Now: a tela de venda faz balcão e retirada, só com o nome escrito, e o pedido em montagem some se a página recarregar
Want: três coisas na tela `/venda`.
1. **Para quem.** O tipo "Entrega" entra. O campo de cliente (F4), nos três tipos, sugere com 4 algarismos ou 2 letras; dá para cadastrar um cliente novo ali mesmo, com telefone, nome e endereço. Na entrega, escolhe-se um endereço do cadastro ou escreve-se outro só para hoje, e o atendente escreve a taxa de entrega, que muda de um bairro para outro (decisão do dono em 29/12/2026): enquanto ela não for escrita ou marcada como "Grátis", o motivo aparece junto do total e não dá para receber. A taxa vira uma linha própria acima do total, e o que ele mostra já conta com ela.
2. **Repetir.** Escolhido o cliente, "Repetir último pedido" põe os itens de volta pelo cadastro de hoje, com o preço de hoje, e diz o que não existe mais ou não está à venda. Junta ao que já está no pedido
3. **Retomar.** O pedido montado e não registrado sobrevive a recarregar a página ou à queda da luz: ao abrir a venda, "Retomar" ou "Descartar", dizendo quantos itens e para quem. O navegador guarda só os itens, o tipo, a mesa, o nome escrito, a taxa, o número do cliente e o identificador, nunca telefone nem endereço; some ao registrar, ao descartar, ao sair e no dia seguinte. Se o pedido já tinha chegado à API antes da queda, retomar e enviar não cria outro
Proof: `frontend/tests/telas/entrega.spec.ts` confere cada frase acima com a API simulada, pelo toque e só pelo teclado, em 1366 × 768 e 1024 × 768, com as regras do design e a foto `docs/telas/venda-entrega.png`. Uma passada com a API de verdade faz uma entrega com cliente novo e taxa, repete o pedido e retoma depois de recarregar
Don't: taxa por bairro ou valor padrão; consulta de CEP; mapa; desconto; mais de uma venda guardada; mudar a API, o `DESIGN.md`, o `theme.css`, o `regras.ts` ou o `factory/`
Expected risk: `high` é previsto: é a venda, e linhas dos testes dela mudam
Size: under 1,000 lines
