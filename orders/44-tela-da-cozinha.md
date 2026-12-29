# Order: tela da cozinha

Who hurts: quem cozinha, que lê papel amassado, não sabe o que vem primeiro e tira a cebola do lanche errado
Now: a API tem a fila e o pronto, mas nenhuma tela mostra. Quem entra com o perfil da cozinha lê que ainda não há tela para ele
Want: a tela `/cozinha`, os três perfis, a primeira de quem é da cozinha, na paleta escura do `DESIGN.md` e no desenho de `docs/telas/cozinha.png`. Fica bem à vista a dois metros, num tablet ou monitor, e não tem o menu ao lado para esse perfil: só o nome da loja, a hora, o som e "Sair".
1. **Cartões.** Um por pedido `na_fila`, do mais antigo para o mais novo: número grande, minutos, tipo, nome ou mesa; em cada item, quantas unidades e o nome; o que tirar, em terracota claro, com "sem"; o que acrescentar, com "mais"; e a observação escrita. Atrasado aparece na cor e na palavra. Nenhum preço, telefone nem endereço. Com mais pedidos do que cabem, a tela rola e diz quantos há embaixo
2. **Pronto** ocupa a largura do cartão, com 64 px. Depois dele, "Desfazer" fica 5 segundos no lugar, sem os outros cartões pularem. Tocar duas vezes não marca o cartão seguinte. Falhou: o cartão continua e diz que não foi marcado
3. **Pedido novo** chega com um som curto e a borda verde por 3 segundos, e o leitor de tela ouve o número. O navegador só toca som depois de um toque: a tela diz se o som está ligado e tem o botão de ligar. O som é feito pelo próprio navegador, sem arquivo de fora
4. **Sempre certo.** Atualiza a cada 3 segundos. O que outro aparelho marcou, cancelou ou desfez aparece na próxima leitura; um pedido cancelado enquanto se cozinha avisa em vez de sumir calado. Sem conexão, avisa em letras grandes há quanto tempo está parada, sem apagar os cartões, e volta sozinha. A tela não deixa o aparelho dormir, quando o navegador permite
Fila vazia: "Nenhum pedido para preparar. O próximo aparece aqui."
Proof: `frontend/tests/telas/cozinha.spec.ts` confere cada frase acima com a API simulada e o relógio parado, em 1366 × 768 e 1024 × 768, com 20 pedidos, as regras do design na paleta escura e a foto `docs/telas/cozinha.png`. Uma passada com a API de verdade marca, desfaz e vê um pedido novo chegar
Don't: tela da fila do balcão; cancelar; escolher a ordem de preparo; marcar item por item; impressão; conexão permanente; arquivo de som; mudar a API, o `DESIGN.md`, o `theme.css`, o `regras.ts` ou o `factory/`
Expected risk: `high` é previsto: é a cozinha, e linhas do teste do menu mudam
Size: under 800 lines
