# Base da API com rota de saúde

## Por quê
Sem um projeto de API que sobe e responde, nenhuma outra ordem do servidor tem onde entrar.

## Prova
| antes | depois |
| --- | --- |
| Não havia projeto de API: o teste falha por falta do projeto. | GET /saude responde ok com o banco no ar e 503 com o banco fora. |

- Teste: `backend/tests/test_saude.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: a ordem cria backend/app/config.py e pyproject.toml.

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. Rodada 1: 3 de 5 (link de node_modules no commit, teste passava sem a consulta, DATABASE_URL exportada podia apontar os testes para outro banco, itens de login fora da ordem). Rodada 2: 5 de 5, as quatro notas conferidas. Nota não bloqueante: recusar PDV_TEST_DB=pdv antes de existirem tabelas (entra na ordem de acesso).

## Risco
`high: backend/app/config.py`

## Desfazer
`git revert -m 1 <merge do pedido 01>` (ache com `git log --merges --grep "pedido 01"`):14 files changed, 1239 insertions(+), 2 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
