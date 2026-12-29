# Instalar com um comando, no computador da loja ou na internet, com backup todo dia

## Por quê
Pôr o sistema numa loja exigia três terminais, Node e Python, não havia como criar uma loja de verdade, e um disco queimado levaria tudo.

## Prova
| antes | depois |
| --- | --- |
| Não existia instalação, criação de loja nem backup. O teste falha na linha construcao porque os programas não existem. | ./instalar.sh instala, cria a loja, atualiza e mostra o endereço; há um backup por dia e ./restaurar.sh volta a qualquer um deles. 79 testes desta ordem passam, e a linha toda também: telas 239, unidade 162 e a API inteira. |

- Teste: `backend/tests/test_instalacao.py` (`PROVED: red before, green after`)
- Risco alto previsto na ordem. Tamanho acima do combinado: 1.128 linhas sem o manual e a ordem, contra 900 da ordem e 1.000 da fábrica; metade é teste, e os consertos da revisão aumentaram. Prova à mão em contêineres de verdade, em projetos e portas próprios. Primeira rodada: instalar do zero, vender, desligar e ligar, atualizar com migração a mais, recusar migração quebrada, 32 dias de cópias que viram 30, restaurar num banco vazio com 17 tabelas iguais, recusar arquivo estragado. Segunda rodada, depois dos consertos: caixa fechado com diferença zero; restauração cortada com o terminal fechado em dois passos, e a loja voltou sozinha com os mesmos números; cortada como falta de luz, e o ./instalar.sh a trouxe de volta com os mesmos números; 30 cópias de data futura, e a nova ficou; versão que migra e não sobe, e a anterior voltou com a cópia indicada e os mesmos números. Das 14 conferências, a que contava as cópias do dia saiu como falha por erro da própria prova: contou também um arquivo .parcial deixado pelo corte proposital; a pasta e o registro mostram uma cópia completa só. Não testado: Windows, servidor na internet com HTTPS, reiniciar o computador de verdade, Ctrl+C com o Docker de verdade.

## Nota da revisão
5 de 5, depois de 3 rodada(s), por um modelo diferente, em chat novo. Na primeira leitura, 3 de 5, com três defeitos: restauração cortada deixava a loja desligada sem aviso, relógio errado apagava a cópia recém-feita, e a instrução para voltar de uma atualização não funcionava depois da migração. Todos corrigidos com teste. Na segunda e na terceira, 5 de 5, sem nota obrigatória. Depois da última leitura só mudaram duas frases do manual, sugeridas por ela.

## Risco
`high: too big to check`

## Desfazer
`git revert -m 1 <merge do pedido 47>` (ache com `git log --merges --grep "pedido 47"`):32 files changed, 1313 insertions(+), 8 deletions(-)

## Checklist (dono)
- [ ] O título faz sentido para um cliente
- [ ] A prova mostra a coisa que eu pedi
- [ ] Nenhum arquivo surpresa na lista
- [ ] Eu sei como desfazer
