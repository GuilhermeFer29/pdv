# Desenvolver: o que não cabe no README

Como ligar tudo pela primeira vez está no [README](../README.md#desenvolver). Rode os comandos a partir da pasta do projeto.

## A loja de exemplo

O `scripts.semear` cria a "Lanchonete Modelo", com produtos, estoque, clientes e três usuários: dono, atendente e cozinha. Digitada no terminal, a senha não aparece na tela nem fica em arquivo. Se preferir, escreva a `SENHA_INICIAL` no `backend/.env` e rode só `(cd backend && uv run python -m scripts.semear)`; depois apague a linha, porque nada mais a usa. Se ela estiver nos dois lugares, vale a do terminal.

Rodar de novo não muda nada, e ele se recusa se o banco já tiver outra loja: não é para banco de verdade.

A **loja de demonstração** é a mesma lanchonete com um mês de vendas, uma fila de agora e entrada com um toque. Ela só existe com `DEMONSTRACAO=sim`, num banco só dela. Para trazer o movimento para hoje, dias depois, rode `uv run python -m scripts.voltar_ao_inicio`, em `backend/`, com as mesmas variáveis do README. O comando se recusa a rodar em qualquer outro banco.

## Esqueceu a senha

O dono cria uma senha nova para qualquer pessoa da loja na tela "Loja", e lá também troca a dele. Se quem esqueceu foi o dono, rode no computador em que o sistema está:

```bash
(cd backend && uv run python -m scripts.nova_senha)
```

O comando pergunta o e-mail e a senha nova, que não aparece na tela, e diz se deu certo. Quem estava dentro com a antiga precisa entrar de novo.

## Refazer as fotos

```bash
(cd frontend && npx playwright test --config tests/fotos/playwright.config.ts)
```

Ele monta o site, volta a demonstração ao início num banco só dela, `pdv_teste_fotos`, vende um pedido e troca todas as fotos de `docs/fotos/`. Precisa do banco no ar e do Chromium de `/usr/bin/chromium-browser`, que também grava o webp: nada mais a instalar. Outro banco vai em `PDV_TEST_DB`, e outra porta, no lugar da 8149, em `PDV_PORTA`. As horas das fotos são as de agora: rode à tarde ou à noite, para o dia ter vendas. Olhe cada uma antes de guardar.

## Mudar uma tabela

As tabelas só mudam por migração. Rode `uv run alembic upgrade head`, em `backend/`, sempre que baixar código novo. Depois de mudar um modelo, gere a migração com `uv run alembic revision --autogenerate -m "o que mudou"`, leia o arquivo criado em `migrations/versions/` e só então aplique. O `tests/test_migracoes.py` falha enquanto modelos e migrações não baterem. Não há comando para voltar uma versão, porque apagaria dados: a correção é uma migração nova. O gerador erra ou não vê estes casos, que se corrigem à mão:

- **Coluna que muda de nome**: ele cria uma nova e apaga a antiga **com os dados dentro**, e nada avisa. Troque as duas linhas por `op.alter_column("lojas", "nome", new_column_name="apelido")`.
- **Coluna obrigatória**: falha se a tabela já tiver linhas, e o teste não percebe, porque o banco dele é vazio. Crie com um valor que sirva às linhas antigas, como `server_default="1"`, e, na linha seguinte, tire com `op.alter_column("lojas", "andares", server_default=None)`.
- **Valor novo numa lista fixa**, como o perfil: `op.execute("ALTER TYPE perfil ADD VALUE 'CAIXA'")`. O banco guarda o nome em maiúsculas.
- **Coluna com uma lista fixa nova**: antes dela, `sa.Enum("PEQUENO", "GRANDE", name="porte").create(op.get_bind())`.
- **Tabela nova com uma lista que já existe**: `postgresql.ENUM(name="perfil", create_type=False)`, de `sqlalchemy.dialects`.
