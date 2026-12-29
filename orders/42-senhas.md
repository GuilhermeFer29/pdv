# Order: senha nova, para quem esqueceu e para quem quer trocar

Who hurts: o atendente que esquece a senha e fica sem trabalhar, porque ninguém consegue criar outra; o dono, que não consegue trocar a própria; e quem instala o sistema, que escreveu a senha no `.env`, como o arquivo sugere, e viu o comando dizer que faltava (aconteceu com o dono em 28/12/2026)
Now: a senha só existe na criação da pessoa. Quem foi desativado não volta. `scripts.semear` só lê `SENHA_INICIAL` do terminal
Want: quatro coisas.
1. **O dono cria uma senha nova para alguém da loja**, na tela da loja: `PUT /api/usuarios/{id}/senha` com a senha nova. Vale para atendente, cozinha e outro dono
2. **O dono troca a própria senha** na mesma tela: `PUT /api/eu/senha` com a atual e a nova. A atual errada conta como tentativa de entrada, com a mesma espera do pedido 18. Os outros perfis pedem ao dono: a tela de entrar diz isso, em "Esqueceu a senha? Peça uma nova ao dono da loja"
   Nos dois casos, quem já estava dentro com a senha antiga, em qualquer aparelho, precisa entrar de novo; quem trocou a própria continua no aparelho em que trocou. A senha nova tem de 8 a 128 letras, pode ser vista antes de salvar, e nunca volta numa resposta, no registro nem numa mensagem de erro
3. **Reativar** quem foi desativado: `POST /api/usuarios/{id}/reativar`, só o dono, na mesma tela. A sessão antiga da pessoa não volta a valer: ela entra com a senha
4. **O dono que esqueceu** usa um comando no computador onde o sistema está instalado: `uv run python -m scripts.nova_senha`, que pergunta o e-mail e a senha nova sem mostrá-la, e diz se deu certo. E `scripts.semear` passa a ler `SENHA_INICIAL` do terminal ou, se faltar, do `backend/.env`; o `.env.example` e o `README.md` explicam os dois jeitos, e o README corrige o `read` que cortava os espaços da senha
Uma migração, que não tira ninguém do sistema no dia em que entra
Proof: `backend/tests/test_senhas.py` confere cada frase da API e dos comandos: a sessão antiga em dois aparelhos, a troca ao mesmo tempo que uma entrada, a espera por tentativas, os três perfis, duas lojas e o `.env`. `frontend/tests/telas/senhas.spec.ts` confere a tela, com as regras do design. Os testes que já existem não conferem menos do que antes
Don't: e-mail de recuperação; senha que vence; código no celular; menu novo; trocar o e-mail ou o perfil de alguém; mudar o `DESIGN.md`, o `theme.css`, o `regras.ts` ou o `factory/`
Expected risk: `high` é previsto: senha, sessão e migração
Size: under 800 lines
