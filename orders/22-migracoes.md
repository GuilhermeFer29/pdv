# Order: o banco de verdade nasce e muda por migrações

Who hurts: o dono: hoje só os testes criam as tabelas. No banco de verdade não há nenhuma, então ninguém consegue entrar; e, quando a loja já tiver dados, uma mudança de tabela feita à mão pode perdê-los
Now: `backend/` não tem como criar nem mudar tabelas fora dos testes
Want: Alembic no `backend/`, com a primeira migração criando todas as tabelas de hoje. `uv run alembic upgrade head`, dentro de `backend/`, leva um banco vazio até a versão atual, e repetir o comando não muda nada. O endereço do banco vem das mesmas configurações da API (`DATABASE_URL`), nunca do `alembic.ini`. Cada mudança de tabela daqui em diante vem com a sua migração: um teste compara o banco criado pelas migrações com os modelos e falha se faltar alguma coisa (tabela, coluna, tipo, obrigatoriedade, índice, unicidade ou chave). As migrações só andam para a frente: voltar uma versão é recusado com uma mensagem clara, porque apagaria dados. O `README.md` do projeto, que ainda não existe na linha, nasce com os comandos para subir tudo na máquina: banco, migrações, API e site
Proof: `backend/tests/test_migracoes.py` sobe um banco de teste vazio só com as migrações, compara com os modelos, repete o `upgrade` sem mudança, confere que uma coluna a mais no modelo é percebida e que voltar é recusado
Don't: dados de exemplo (próximo pedido); criar tabelas quando a API sobe; mudar os modelos; mexer no `docker-compose.yml` ou no `factory/`; rodar qualquer coisa contra o banco `pdv`
Expected risk: `high` é previsto: entram o pacote `alembic` (`pyproject.toml`) e a pasta `migrations`, que o classificador sempre marca
Size: under 350 lines, sem contar o `uv.lock`
