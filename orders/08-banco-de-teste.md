# Order: uma rodada de testes por vez em cada banco de teste

Who hurts: quem constrói em duas estações ao mesmo tempo: os testes da API de uma apagam as tabelas de teste da outra, e um teste falha sem ter nada errado. Aconteceu na prova do pedido 05 e num teste do pedido 06
Now: desde o pedido 04, cada teste esvazia o banco de teste antes de rodar. Duas rodadas ao mesmo tempo no mesmo banco se atropelam
Want: em `backend/tests/conftest.py`, a rodada pega uma trava do PostgreSQL com o nome do banco de teste e fica com ela até acabar; outra rodada no mesmo banco espera a vez. Bancos de teste com nomes diferentes não esperam um pelo outro. Se a rodada cair, a trava solta sozinha, porque ela vive na conexão
Proof: `backend/tests/test_banco_de_teste.py` tenta pegar a mesma trava por outra conexão durante a rodada e não consegue; e consegue a trava de outro nome de banco
Don't: mudar o que os testes conferem; mudar `factory/`; criar um banco por estação
Size: under 50 lines
