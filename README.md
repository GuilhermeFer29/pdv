# PDV Balcão

Ponto de venda que roda no navegador, para comércio de bairro. API em FastAPI, banco PostgreSQL e site em React. O que vai ser construído está no [PLANO.md](PLANO.md), as regras de tela no [DESIGN.md](DESIGN.md) e o jeito de trabalhar no [AGENTS.md](AGENTS.md).

## Subir na sua máquina

Precisa de Docker, de [uv](https://docs.astral.sh/uv/), que cuida do Python, e de Node.js com npm. Rode tudo a partir da pasta do projeto:

```bash
docker compose up -d postgres
cp -n backend/.env.example backend/.env    # só na primeira vez: preencha o JWT_SECRET, o arquivo diz como
(cd backend && uv run alembic upgrade head)
(cd backend && uv run uvicorn app.main:app --reload)
(cd frontend && npm install && npm run dev)    # em outro terminal
```

O site abre em http://localhost:5173 e a API responde em http://127.0.0.1:8000/api/saude. O banco nasce sem nenhuma loja e sem nenhum usuário.

## Mudar uma tabela

As tabelas só mudam por migração. Rode `uv run alembic upgrade head`, em `backend/`, sempre que baixar código novo. Depois de mudar um modelo, gere a migração com `uv run alembic revision --autogenerate -m "o que mudou"`, leia o arquivo criado em `migrations/versions/` e só então aplique. O gerador erra ou não vê estes casos, que se corrigem à mão:

- **Coluna obrigatória**: falha se a tabela já tiver linhas, e o teste não percebe, porque o banco dele é vazio. Crie com `server_default="1"` e, na linha seguinte, tire com `op.alter_column("lojas", "andares", server_default=None)`.
- **Valor novo numa lista fixa**, como o perfil: `op.execute("ALTER TYPE perfil ADD VALUE 'CAIXA'")`. O banco guarda o nome em maiúsculas.
- **Coluna com uma lista fixa nova**: antes dela, `sa.Enum("PEQUENO", "GRANDE", name="porte").create(op.get_bind())`.
- **Tabela nova com uma lista que já existe**: `postgresql.ENUM(name="perfil", create_type=False)`, de `sqlalchemy.dialects`.

`tests/test_migracoes.py` falha enquanto modelos e migrações não baterem. Não há comando para voltar uma versão, porque apagaria dados: a correção é uma migração nova.

## Testes

```bash
(cd backend && uv run pytest)
(cd frontend && npm test && npx playwright test)
```

Precisam do banco no ar. Os da API usam um banco só deles, `pdv_teste`. Os de tela usam o Chromium de `/usr/bin/chromium-browser`.
