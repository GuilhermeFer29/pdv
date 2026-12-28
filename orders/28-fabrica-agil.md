# Order: menos etapas até o sistema pronto

Who hurts: o dono, que espera etapas demais: faltavam cerca de 36, e duas já prontas foram divididas só por causa do limite de 400 linhas, com prova e revisão em dobro
Now: `factory/risk.py` chama de grande demais o que passa de 400 linhas e conta cada foto de tela como 1.998; `AGENTS.md` pede 5 de 5 em tudo; `factory/prove.sh` roda os três conjuntos de testes um depois do outro
Want: por decisão do dono em 28/12/2026 ("Sim pode alterar para agilizar tudo"):
1. O limite passa a 1.000 linhas, e uma ordem traz a função inteira, regra e tela. As fotos de `docs/telas/` não contam linhas; qualquer outro arquivo binário continua contando
2. A nota 5 de 5 continua obrigatória no que o classificador chama de risco alto: login, dinheiro, venda, pedido, cozinha, pagamento, estoque, caixa, relatórios, migrações, configurações, pacotes, design, fábrica e linha trocada em teste. O resto passa por uma leitura, e repete só se houver defeito de verdade. Notas opcionais vão para `docs/ajustes-finais.md`, que nasce com as que já existem
3. `prove.sh` roda API, unidade e telas ao mesmo tempo. Nenhum teste deixa de rodar, e a falha de qualquer um dos três continua recusando
4. `PLANO.md` guarda a lista do que falta e as decisões do dono tomadas durante a construção
O classificador ganha os nomes de arquivo desses assuntos, com maiúscula ou não, para a regra 2 ser conferida pelo classificador e não pela memória
Proof: não há teste de `factory/` no projeto. A prova é rodar: o classificador com linhas montadas, antes e depois, e o `prove.sh` novo numa estação, com tudo certo e com uma falha em cada um dos três conjuntos
Don't: tirar a prova, a revisão por outro modelo ou o isolamento; mexer em `loop.py` ou `new.sh`; mudar teste ou código do sistema
Expected risk: `high` é previsto: muda a própria fábrica
Size: under 200 lines
