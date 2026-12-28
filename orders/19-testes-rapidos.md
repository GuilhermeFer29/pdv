# Order: testes da API mais rápidos

Who hurts: quem constrói: cada prova, revisão e conferência espera a rodada inteira, que cresce a cada pedido e já passou de um minuto
Now: `backend/tests/conftest.py` recria todas as tabelas antes de cada teste, e isso toma quase todo o tempo da rodada
Want: as tabelas são criadas uma vez por rodada, do zero, e antes de cada teste só são esvaziadas, com os números voltando a começar do 1. A conexão dos testes continua esperando o disco como a de verdade: sem essa espera a rodada ganharia mais uns 10 segundos, mas o teste de duas contagens ao mesmo tempo pegaria o erro só em 2 de cada 3 vezes (medido na revisão). Continua valendo que os testes só rodam em banco com nome `pdv_teste...`
Proof: `backend/tests/test_banco_de_teste.py` confere que as tabelas são as mesmas de um teste para o outro, que o segundo teste não vê nada do primeiro e que os números recomeçam do 1. O tempo antes e depois vai no cartão
Don't: mudar o que qualquer teste confere; rodar testes em paralelo por conta própria; mudar o sistema (`backend/app/`), o `factory/` ou a trava do pedido 08
Size: under 70 lines
