# PDV Balcão

Ponto de venda que roda no navegador, para comércio de bairro. API em FastAPI, banco PostgreSQL e site em React. O que vai ser construído está no [PLANO.md](PLANO.md), as regras de tela no [DESIGN.md](DESIGN.md) e o jeito de trabalhar no [AGENTS.md](AGENTS.md).

## Instalar numa loja

`./instalar.sh` põe tudo no ar com Docker: o sistema, o banco e o backup de todo dia. O passo a passo, para quem não programa, está em [docs/instalar.md](docs/instalar.md). O que segue é só para desenvolver.

## Subir na sua máquina

Precisa de Docker, de [uv](https://docs.astral.sh/uv/), que cuida do Python, e de Node.js com npm. Rode tudo a partir da pasta do projeto:

```bash
docker compose up -d --wait postgres
cp -n backend/.env.example backend/.env    # só na primeira vez: preencha o JWT_SECRET, o arquivo diz como
(cd backend && uv run alembic upgrade head)
(cd backend && uv run uvicorn app.main:app --reload)
(cd frontend && npm install && npm run dev)    # em outro terminal
```

O site abre em http://localhost:5173 e a API responde em http://127.0.0.1:8000/api/saude. Para ter com o que entrar, crie a loja de exemplo, a "Lanchonete Modelo", com produtos, estoque, clientes e três usuários:

```bash
(cd backend && IFS= read -rsp "Escolha uma senha de 8 letras ou mais: " SENHA_INICIAL && echo && export SENHA_INICIAL && uv run python -m scripts.semear)
```

Assim a senha não aparece na tela nem fica em arquivo. Se preferir, escreva a `SENHA_INICIAL` no `backend/.env` e rode só `(cd backend && uv run python -m scripts.semear)`; depois apague a linha, porque nada mais a usa. Se ela estiver nos dois lugares, vale a do terminal. No fim, o comando diz os três e-mails de entrada: dono, atendente e cozinha. Rodar de novo não muda nada, e ele se recusa se o banco já tiver outra loja: não é para banco de verdade.

## Esqueceu a senha

O dono cria uma senha nova para qualquer pessoa da loja na tela "Loja", e lá também troca a dele. Se quem esqueceu foi o dono, rode no computador em que o sistema está instalado:

```bash
(cd backend && uv run python -m scripts.nova_senha)
```

O comando pergunta o e-mail e a senha nova, que não aparece na tela, e diz se deu certo. Quem estava dentro com a antiga precisa entrar de novo.

## Ver o sistema cheio

A **loja de demonstração** é a mesma lanchonete com um mês de vendas inventadas, uma fila de agora e entrada com um toque, sem senha. Ela só existe com `DEMONSTRACAO=sim`, num banco só dela, e a volta ao início se recusa a rodar em qualquer outro. Com o Docker, veja a parte 8 do [docs/instalar.md](docs/instalar.md). Para rodar daqui, na porta 8048:

```bash
docker exec pdv-db createdb -U pdv pdv_demonstracao    # só na primeira vez
(cd frontend && npm run build)
(    # os parênteses: fora deles, este terminal continua com o banco de sempre
  export DEMONSTRACAO=sim DATABASE_URL=postgresql+asyncpg://pdv:pdv-local@127.0.0.1:55433/pdv_demonstracao PASTA_DO_SITE="$PWD/frontend/dist"
  cd backend && uv run alembic upgrade head && uv run python -m scripts.semear --demonstracao && uv run uvicorn app.main:app --port 8048
)
```

Dias depois, com as mesmas variáveis, `uv run python -m scripts.voltar_ao_inicio`, em `backend/`, apaga o que foi mexido e traz o movimento para hoje.

## Mudar uma tabela

As tabelas só mudam por migração. Rode `uv run alembic upgrade head`, em `backend/`, sempre que baixar código novo. Depois de mudar um modelo, gere a migração com `uv run alembic revision --autogenerate -m "o que mudou"`, leia o arquivo criado em `migrations/versions/` e só então aplique. O `tests/test_migracoes.py` falha enquanto modelos e migrações não baterem. Não há comando para voltar uma versão, porque apagaria dados: a correção é uma migração nova. O gerador erra ou não vê estes casos, que se corrigem à mão:

- **Coluna que muda de nome**: ele cria uma nova e apaga a antiga **com os dados dentro**, e nada avisa. Troque as duas linhas por `op.alter_column("lojas", "nome", new_column_name="apelido")`.
- **Coluna obrigatória**: falha se a tabela já tiver linhas, e o teste não percebe, porque o banco dele é vazio. Crie com um valor que sirva às linhas antigas, como `server_default="1"`, e, na linha seguinte, tire com `op.alter_column("lojas", "andares", server_default=None)`.
- **Valor novo numa lista fixa**, como o perfil: `op.execute("ALTER TYPE perfil ADD VALUE 'CAIXA'")`. O banco guarda o nome em maiúsculas.
- **Coluna com uma lista fixa nova**: antes dela, `sa.Enum("PEQUENO", "GRANDE", name="porte").create(op.get_bind())`.
- **Tabela nova com uma lista que já existe**: `postgresql.ENUM(name="perfil", create_type=False)`, de `sqlalchemy.dialects`.

## Testes

```bash
(cd backend && uv run pytest)
(cd frontend && npm test && npx playwright test)
```

Precisam do banco no ar. Os da API usam um banco só deles, `pdv_teste`. Os de tela usam o Chromium de `/usr/bin/chromium-browser`.

```bash
(cd frontend && npm run test:completo)
```

Este é um dia inteiro da loja contra a API de verdade, do cadastro ao relatório: uma vez só com o dedo e outra só com o teclado. Fica fora dos comandos de cima porque monta o site e sobe a API, numa porta livre e num banco só dele, `pdv_teste_completo`. Outro banco vai em `PDV_TEST_DB`, sempre com o nome começando em `pdv_teste`. Nada é apagado: cada rodada cria as suas lojas.
