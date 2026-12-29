#!/usr/bin/env bash
# The demonstration as it is when installed, brought back to now, in a database of its own. It is what the pictures of docs/fotos/ show.
set -euo pipefail
cd "$(dirname "$0")/../.."
BANCO="${PDV_TEST_DB:-pdv_teste_fotos}"
[[ "$BANCO" =~ ^pdv_teste[a-z0-9_]*$ ]] || { echo "PDV_TEST_DB=$BANCO não é um banco de teste: o nome precisa começar com pdv_teste" >&2; exit 1; }
export DATABASE_URL="postgresql+asyncpg://pdv:pdv-local@127.0.0.1:55433/$BANCO" JWT_SECRET=segredo-usado-apenas-nos-testes-automaticos DEMONSTRACAO=sim PASTA_DO_SITE="$PWD/dist/fotos"

node_modules/.bin/vite build --outDir "$PASTA_DO_SITE" --emptyOutDir --logLevel error
docker exec pdv-db psql -U pdv -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$BANCO'" | grep -q 1 || docker exec pdv-db createdb -U pdv "$BANCO"
cd ../backend
uv run -q alembic upgrade head
uv run -q python -m scripts.semear --demonstracao
uv run -q python -m scripts.voltar_ao_inicio
exec uv run -q uvicorn app.main:app --host 127.0.0.1 --port "$PDV_PORTA" --log-level warning
