# Order: loja de demonstração, para o portfólio e para apresentar a clientes

Who hurts: quem quer mostrar o sistema e abre uma loja vazia, com relatório sem venda nenhuma; e o visitante, que não vai criar cadastro nem pedir senha para olhar
Now: `scripts.semear` cria os cadastros, sem nenhuma venda. A tela de entrar pede e-mail e senha
Want: três coisas, que só existem quando a instalação é de demonstração (`DEMONSTRACAO=sim` na configuração; sem isso, nada aparece e nenhuma rota responde).
1. **Um mês de movimento.** `scripts.semear --demonstracao` cria a "Lanchonete Modelo" com 30 dias de vendas inventadas, com cara de verdade: pico no almoço e à noite, fim de semana mais cheio, os três tipos, as quatro formas, taxas, cancelamentos, perdas e caixas fechados, alguns com diferença pequena; e, hoje, um caixa aberto e uma fila com pedidos prontos, atrasados e em preparo. Tudo fecha pelas mesmas contas do relatório. Sorteio de semente fixa. Nenhum nome, telefone ou endereço de pessoa real
2. **Entrar com um toque.** A tela de entrar mostra "Ver como dono", "Ver como atendente" e "Ver como cozinha", e uma faixa em todas as telas: "Demonstração. Os dados voltam ao início todo dia. Não escreva dados de pessoas de verdade."
3. **Volta ao início sozinha**, toda madrugada, e por um comando. Só apaga e recria dentro do banco da demonstração, e se recusa a rodar em qualquer outro. Ninguém troca senha, desativa pessoa nem muda o nome da loja numa demonstração
O portfólio ganha depois, em pedido próprio dele, o endereço e as fotos
Proof: `backend/tests/test_demonstracao.py` confere cada frase, inclusive que sem a configuração nada disso existe e que a volta ao início se recusa num banco comum; `frontend/tests/telas/demonstracao.spec.ts` confere a entrada com um toque e a faixa
Don't: publicar; contar visitas; guardar quem visitou; formulário de contato; misturar com uma loja de verdade
Expected risk: `high` é previsto: entrada no sistema, configuração e apagar dados de demonstração
Size: under 1,000 lines
