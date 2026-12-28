# O banco nasce e muda por migrações

## Por quê
No banco de verdade não havia nenhuma tabela, então ninguém conseguia entrar; e mudar tabela à mão, com a loja já em uso, podia perder dados.

## Prova
| antes | depois |
| --- | --- |
| Só os testes criavam as tabelas; o banco de verdade ficava vazio | `uv run alembic upgrade head` cria tudo num banco vazio e repetir não muda nada; um teste falha se modelo e migração não baterem; o README ensina a subir tudo na máquina |

- Teste: `backend/tests/test_migracoes.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: entram o pacote alembic e a pasta migrations.

## Nota da revisão
5 de 5, depois de 3 rodada(s), por um modelo diferente, em chat novo. Primeira leitura 4 de 5: comando do README partia da pasta errada, faltavam os casos que o gerador erra, e o tamanho. Segunda 4 de 5: renomear coluna apagaria os dados sem aviso. Terceira 5 de 5, com a receita de renomear conferida numa tabela com linhas.

## Risco
`high: backend/app/config.py`

## Desfazer
`git revert -m 1 <merge do pedido 22>` (ache com `git log --merges --grep "pedido 22"`):9 files changed, 488 insertions(+), 1 deletion(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
