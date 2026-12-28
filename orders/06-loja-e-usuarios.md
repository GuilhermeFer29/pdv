# Order: dados da loja e cadastro de usuários

Who hurts: o dono, que precisa dar acesso ao atendente e à cozinha, tirar o acesso de quem saiu e ajustar o nome da loja e o tempo que marca um pedido como atrasado
Now: lojas e usuários só existem se alguém gravar direto no banco. Nenhuma rota confere perfil nem filtra por loja
Want: `backend/app/deps.py` ganha `exigir_perfil` (com os atalhos `exigir_dono` e `exigir_balcao`), `da_loja` e `buscar_da_loja`: toda consulta de tabela de negócio parte deles, e a loja é sempre a do usuário que entrou. A loja ganha `minutos_atraso` (15 por padrão, de 1 a 240). Rotas em `routers/loja.py`, regras em `services/loja.py`, formatos em `schemas/loja.py`: `GET /api/loja` (qualquer perfil), `PUT /api/loja` (dono), `GET /api/usuarios`, `POST /api/usuarios` e `POST /api/usuarios/{id}/desativar` (dono). O e-mail é guardado em minúsculas e não se repete (409); a senha tem de 8 a 128 caracteres e nunca volta na resposta; ninguém desativa o próprio acesso (422); usuário de outra loja não existe para quem chama (404). `pyproject.toml` e `uv.lock` ganham `email-validator`
Proof: `backend/tests/test_loja.py` confere cada regra acima, os três perfis (atendente e cozinha não cadastram nem listam usuários) e o isolamento: uma loja não lista, não altera nem desativa nada da outra, e o teste falha se o filtro por loja for retirado
Don't: criar produtos, clientes, estoque ou tela; trocar senha, editar usuário ou reativar acesso; limitar tentativas de entrada
Expected risk: `high` é previsto: o pedido muda `deps.py` e `pyproject.toml`
Size: under 380 lines (eram 330; a diferença são recusas de entrada inválida e os testes delas), sem contar o `uv.lock`
