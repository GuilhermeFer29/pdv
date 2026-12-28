# PDV Balcão

Ponto de venda que roda no navegador, para comércio de bairro. API em FastAPI, banco PostgreSQL e site em React.

## O que precisa estar instalado

- Docker, para o banco
- [uv](https://docs.astral.sh/uv/), que cuida do Python e dos pacotes da API
- Node.js com npm, para o site

## Subir na sua máquina

Na pasta do projeto, o banco:

```bash
docker compose up -d postgres
```

Em `backend/`, a configuração (só na primeira vez), as migrações e a API:

```bash
cp .env.example .env    # abra o .env e preencha o JWT_SECRET: o comando que gera um está no próprio arquivo
uv run alembic upgrade head
uv run uvicorn app.main:app --reload
```

Em outro terminal, em `frontend/`, o site:

```bash
npm install
npm run dev
```

O site abre em http://localhost:5173 e a API responde em http://127.0.0.1:8000/api/saude. O banco nasce sem nenhuma loja e sem nenhum usuário.

## Mudar uma tabela

As tabelas só mudam por migração. Rode `uv run alembic upgrade head` sempre que baixar código novo: sem novidade, ele não muda nada.

Depois de mudar um modelo em `backend/app/models/`, gere a migração em `backend/`, leia o arquivo criado em `migrations/versions/` e aplique:

```bash
uv run alembic revision --autogenerate -m "o que mudou"
uv run alembic upgrade head
```

O gerador não percebe um valor novo numa lista fixa, como o perfil do usuário: escreva essa parte à mão. `tests/test_migracoes.py` falha enquanto faltar alguma coisa. Não há comando para voltar uma versão, porque apagaria dados: a correção é uma migração nova.

## Testes

Com o banco no ar:

```bash
cd backend && uv run pytest
cd frontend && npm test && npx playwright test
```

Os da API usam um banco só deles, `pdv_teste`, criado na hora. Os de tela usam o Chromium instalado em `/usr/bin/chromium-browser`.

## Onde está cada coisa

- [PLANO.md](PLANO.md): o que vai ser construído, em que ordem e por quê
- [DESIGN.md](DESIGN.md): cores, letras, medidas e regras de tela
- [AGENTS.md](AGENTS.md): como a fábrica trabalha. Os pedidos ficam em `orders/`, os cartões em `cards/` e os scripts em `factory/`
