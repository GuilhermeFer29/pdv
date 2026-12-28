# Order: cada cópia do código testa as telas na sua própria porta

Who hurts: quem constrói em duas estações ao mesmo tempo: os testes de tela de todas usam a porta 5174, e a segunda a rodar falha com "porta em uso" sem ter nada errado. Aconteceu na prova do pedido 11, enquanto o pedido 10 rodava
Now: `frontend/playwright.config.ts` sobe o servidor de teste sempre na porta 5174
Want: a porta do servidor de teste sai do caminho da pasta da cópia (`frontend/tests/telas/porta.ts`): a mesma pasta dá sempre a mesma porta, pastas diferentes dão portas diferentes, sempre entre 5200 e 5899, longe das portas que o projeto usa para outras coisas (5173, 5175, 8000). `playwright.config.ts` passa a usar essa porta
Proof: `frontend/tests/unidade/porta.test.ts` confere que a mesma pasta repete a porta, que a pasta principal e as estações têm portas diferentes, que a porta fica na faixa, e que o `playwright.config.ts` não tem mais porta fixa
Don't: mudar o que os testes de tela conferem; mudar `factory/`
Size: under 50 lines
