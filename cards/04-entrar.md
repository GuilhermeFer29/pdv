# Entrar com e-mail e senha

## Por quê
Dono, atendente e cozinha não tinham como se identificar, e nenhuma rota sabia quem chama nem de qual loja.

## Prova
| antes | depois |
| --- | --- |
| Não havia tabelas nem rota de entrada: o teste nem carrega. | POST /api/entrar devolve a sessão com nome, perfil e loja; GET /api/eu diz quem entrou. Senha errada, e-mail desconhecido e acesso desativado recebem a mesma resposta e dão o mesmo trabalho. A loja vem do cadastro do usuário. |

- Teste: `backend/tests/test_acesso.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem: cria deps.py, routers/auth.py e services/auth.py. O banco de teste passa a ser esvaziado pelos testes, com autorização do dono em 28/12/2026.

## Nota da revisão
5 de 5, depois de 2 rodada(s), por um modelo diferente, em chat novo. Revisor de segurança. Rodada 1: 4 de 5 (faltava testar a loja do contexto, o mesmo trabalho para acesso desativado, e texto inválido derrubava a rota). Rodada 2: 5 de 5; o revisor quebrou cada regra numa cópia e os testes acusaram. Para depois: da_loja e buscar_da_loja entram com a primeira rota de negócio.

## Risco
`high: backend/app/deps.py`

## Desfazer
`git revert -m 1 <merge do pedido 04>` (ache com `git log --merges --grep "pedido 04"`):15 files changed, 366 insertions(+), 4 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
