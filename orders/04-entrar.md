# Order: entrar com e-mail e senha

Who hurts: o dono, o atendente e a cozinha, que hoje não têm como se identificar; e toda rota de cadastro e de venda, que precisa saber quem chama e de qual loja
Now: a API tem senha embaralhada e sessão assinada, mas nenhuma tabela e nenhuma rota de entrada
Want: tabelas `lojas` e `usuarios` (`backend/app/models/`, um arquivo por assunto) com os perfis dono, atendente e cozinha. `POST /api/entrar` recebe e-mail e senha e devolve a sessão com nome, perfil e loja; e-mail desconhecido, senha errada e acesso desativado recebem a mesma resposta e gastam o mesmo trabalho. `GET /api/eu` diz quem entrou. `backend/app/deps.py` ganha `get_contexto`, que reconhece a sessão e tira a loja do cadastro do usuário, nunca do que o navegador manda. A regra fica em `services/auth.py`, os formatos em `schemas/auth.py`, a rota em `routers/auth.py`, ligada em `main.py`. Os testes ganham `tests/ajudas.py` e as fixtures `dono` e `outra_loja`
Proof: `backend/tests/test_acesso.py` entra, vê quem entrou, e confere cada recusa: senha errada, e-mail desconhecido, acesso desativado, sessão ausente, falsa, vencida, de usuário que não existe ou que foi desativado depois
Don't: criar cadastro de usuário, de loja ou qualquer rota de negócio; limitar tentativas de entrada (pedido próprio); criar tela
Expected risk: `high` é previsto: o pedido cria `deps.py`, `routers/auth.py` e `services/auth.py`
Size: under 330 lines
