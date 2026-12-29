#!/usr/bin/env bash
# The whole system for one round: the site as it is installed and the real API, over a test database. Each round makes its own stores, so nothing is ever erased.
set -euo pipefail
cd "$(dirname "$0")/../.."
BANCO="${PDV_TEST_DB:-pdv_teste_completo}"
[[ "$BANCO" =~ ^pdv_teste[a-z0-9_]*$ ]] || { echo "PDV_TEST_DB=$BANCO não é um banco de teste: o nome precisa começar com pdv_teste" >&2; exit 1; }
SERVIDOR=pdv:pdv-local@127.0.0.1:55433
export DATABASE_URL="postgresql+asyncpg://$SERVIDOR/$BANCO" JWT_SECRET=segredo-usado-apenas-nos-testes-automaticos PASTA_DO_SITE="$PWD/dist/completo"

node_modules/.bin/vite build --outDir "$PASTA_DO_SITE" --emptyOutDir --logLevel error
cd ../backend
uv run -q python - "postgresql://$SERVIDOR/postgres" "$BANCO" <<'PY'
import asyncio, asyncpg, sys
async def criar(servidor, banco):
    conexao = await asyncpg.connect(servidor)
    if not await conexao.fetchval("SELECT 1 FROM pg_database WHERE datname = $1", banco):
        await conexao.execute(f'CREATE DATABASE "{banco}"')
asyncio.run(criar(*sys.argv[1:]))
PY
uv run -q alembic upgrade head
for quem in dedo teclado; do
  printf '%s\n' "Lanchonete do $quem" 'Davi Reis' "$quem-$PDV_RODADA@loja.example" segredo-do-davi segredo-do-davi | uv run -q python -m scripts.criar_loja
done
exec uv run -q uvicorn app.main:app --host 127.0.0.1 --port "$PDV_PORTA" --log-level warning
