#!/bin/sh
# Como o sistema liga: primeiro as tabelas, uma vez, e só depois a API. Se as tabelas não ficam prontas, ela não sobe.
if ! python -m alembic upgrade head; then
  echo "O SISTEMA NÃO SUBIU: não foi possível preparar as tabelas do banco. O motivo está nas linhas acima." >&2
  exit 1
fi
exec uvicorn app.main:app --host 0.0.0.0 --port 8000
