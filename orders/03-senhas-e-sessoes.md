# Order: senhas embaralhadas e sessão assinada

Who hurts: o pedido de entrar no sistema, que precisa guardar senha sem que ninguém consiga ler e reconhecer quem já entrou
Now: a API não tem nada de senha nem de sessão
Want: `backend/app/security.py` com quatro funções: `hash_password` e `verify_password` (Argon2id) e `create_access_token` e `decode_access_token` (sessão assinada, válida por 12 horas, que só carrega o número do usuário). `backend/app/config.py` ganha `jwt_secret`, obrigatório e com 32 caracteres ou mais: sem ele a API não sobe. `backend/.env.example` mostra as variáveis, sem valor de segredo. `backend/pyproject.toml` e `uv.lock` ganham `argon2-cffi` e `pyjwt`. Em `backend/tests/conftest.py`, os testes passam a usar um segredo só deles e recusam rodar num banco cujo nome não comece com `pdv_teste`, porque apagam as tabelas
Proof: `backend/tests/test_seguranca.py` confere a senha embaralhada, a sessão que vai e volta, a recusa de sessão vencida, falsa, assinada com outro segredo ou sem validade, a recusa de segredo curto ou ausente e a recusa de banco que não é de teste
Don't: criar tabelas, rotas ou tela de entrada; guardar qualquer segredo no repositório
Expected risk: `high` é previsto: o pedido muda `config.py` e `pyproject.toml` e cria `security.py`
Size: under 200 lines, sem contar o `uv.lock`
