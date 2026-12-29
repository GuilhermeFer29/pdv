# Uma imagem só: o site montado e a API que o entrega. Quem a monta é o ./instalar.sh.
FROM node:24-slim AS site
WORKDIR /site
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim AS pacotes
COPY --from=astral/uv:0.11.27 /uv /bin/
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=0
WORKDIR /sistema
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --locked --no-dev --no-install-project

FROM python:3.13-slim
RUN useradd --system --uid 10001 --no-create-home pdv
WORKDIR /sistema
ENV PATH=/sistema/.venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PASTA_DO_SITE=/sistema/site
COPY --from=pacotes /sistema/.venv .venv
# `--chown`: a pasta de quem instala pode ter sido baixada com permissão só para essa pessoa. No compose, o contêiner não escreve em nada.
COPY --chown=pdv backend/ instalacao/subir.sh ./
COPY --chown=pdv --from=site /site/dist site
USER pdv
EXPOSE 8000
CMD ["sh", "subir.sh"]
