# Order: base da API

Who hurts: todo pedido seguinte de cadastro e de venda, que precisa de uma API no ar e de um banco de teste
Now: o repositório não tem código; não existe API nem banco
Want: API em FastAPI com a rota `GET /api/saude`, que só responde `ok` se alcançar o PostgreSQL. Arquivos: `docker-compose.yml` (PostgreSQL local na porta 55433), `backend/pyproject.toml` e `uv.lock`, `backend/app/config.py`, `database.py`, `main.py`, `routers/saude.py` e as fixtures de teste em `backend/tests/conftest.py`, que criam o banco de teste e usam a mesma fábrica de sessão do sistema. O nome do banco de teste vem de `PDV_TEST_DB`, para a prova rodar o código antigo em outro banco, e os testes sempre usam o PostgreSQL local, mesmo com um `DATABASE_URL` exportado. Com o banco fora do ar, a rota responde 503. O `.gitignore` passa a ignorar também o atalho `node_modules` que a estação cria
Proof: `backend/tests/test_saude.py` chama a rota e confere a resposta
Don't: criar tabelas, login ou qualquer rota de negócio
Expected risk: `high` é previsto: o pedido cria `pyproject.toml`, `config.py` e `docker-compose.yml`, que o classificador sempre marca
Size: under 250 lines, sem contar o `uv.lock`
