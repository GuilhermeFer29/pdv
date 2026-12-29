# Order: loja de demonstração, para as fotos do portfólio e para apresentar a clientes

Mudança de 29/12/2026, decidida pelo dono: a demonstração não vai para a internet agora. Ela roda no computador, para tirar as fotos, para apresentar a um cliente e para quem baixar o projeto ver o sistema cheio. Por isso a volta ao início deixou de ser automática, de madrugada, e ficou só o comando.

Who hurts: quem quer mostrar o sistema e abre uma loja vazia, com relatório sem venda nenhuma; e o visitante, que não vai criar cadastro nem pedir senha para olhar
Now: `scripts.semear` cria os cadastros, sem nenhuma venda. A tela de entrar pede e-mail e senha
Want: três coisas, que só existem quando a instalação é de demonstração (`DEMONSTRACAO=sim` na configuração; sem isso, nada aparece e nenhuma rota responde).
1. **Um mês de movimento.** `scripts.semear --demonstracao` cria a "Lanchonete Modelo" com 30 dias de vendas inventadas, com cara de verdade: pico no almoço e à noite, fim de semana mais cheio, os três tipos, as quatro formas, taxas, cancelamentos, perdas e caixas fechados, alguns com diferença pequena; e, hoje, um caixa aberto e uma fila com pedidos prontos, atrasados e em preparo. Tudo fecha pelas mesmas contas do relatório. Sorteio de semente fixa. Nenhum nome, telefone ou endereço de pessoa real
2. **Entrar com um toque.** A tela de entrar mostra "Ver como dono", "Ver como atendente" e "Ver como cozinha", e uma faixa em todas as telas: "Demonstração, com dados inventados. Não escreva dados de pessoas de verdade."
3. **Volta ao início por um comando**, que também faz o "hoje" da demonstração voltar a ser hoje, dias depois. Só apaga e recria dentro do banco da demonstração, e se recusa a rodar em qualquer outro. Ninguém troca senha, desativa pessoa nem muda o nome da loja numa demonstração
O portfólio ganha depois, em pedido próprio dele, as fotos e o link do projeto
Proof: `backend/tests/test_demonstracao.py` confere cada frase, inclusive que sem a configuração nada disso existe e que a volta ao início se recusa num banco comum; `frontend/tests/telas/demonstracao.spec.ts` confere a entrada com um toque e a faixa
Don't: publicar; agendar a volta ao início; contar visitas; guardar quem visitou; formulário de contato; misturar com uma loja de verdade
Expected risk: `high` é previsto: entrada no sistema, configuração e apagar dados de demonstração
Size: under 1,000 lines
