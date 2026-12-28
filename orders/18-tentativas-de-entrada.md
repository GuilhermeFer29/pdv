# Order: limite de senhas erradas na entrada

Who hurts: o dono: hoje um programa pode testar senhas sem parar até acertar a de alguém da loja, e ver ou mudar tudo
Now: `POST /api/entrar` aceita qualquer número de tentativas
Want: depois de 5 senhas erradas para o mesmo e-mail em 15 minutos, a entrada desse e-mail espera: `POST /api/entrar` responde 429, com a mensagem em português dizendo em quantos minutos tentar de novo e o cabeçalho `Retry-After` em segundos, mesmo que a senha venha certa. A espera acaba quando a mais antiga das 5 completa 15 minutos. Entrar com a senha certa zera a conta. O e-mail que não tem cadastro conta do mesmo jeito e recebe as mesmas respostas, para ninguém descobrir quem tem cadastro. Quem já está dentro continua: a sessão aberta não é afetada. Várias tentativas ao mesmo tempo não passam do limite. A conta fica no banco (tabela `entradas_recusadas` em `backend/app/models/acesso.py`), para valer depois de reiniciar a API; ela guarda um resumo do e-mail e não o e-mail digitado, porque às vezes a pessoa digita a senha no campo errado. O que passou de 15 minutos é apagado a cada tentativa. Regras em `services/auth.py`
Proof: `backend/tests/test_tentativas.py` confere cada regra acima, com o relógio avançado no teste, e dez tentativas ao mesmo tempo
Don't: bloquear por endereço de rede; captcha; avisar por e-mail; desativar o usuário; mudar o que os testes de `test_acesso.py` conferem; tela
Expected risk: `high` é previsto: o pedido muda `services/auth.py` e talvez `routers/auth.py`
Size: under 250 lines
