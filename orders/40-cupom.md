# Order: cupom na tela, da cozinha e do cliente

Who hurts: o cliente que pede o comprovante, sobretudo na entrega; e quem apresenta o sistema a uma loja, que precisa mostrar o cupom sem ter impressora
Now: não existe cupom. O dono ainda não tem impressora (29/12/2026)
Want: duas vias, vistas numa janela como sairiam no papel e, para quem tiver impressora, impressas pelo próprio navegador, com as regras de "Impressão térmica de 80 mm" do `DESIGN.md`: preto no branco, 48 caracteres por linha.
1. **Via da cozinha:** número e itens em tamanho dobrado, tipo, mesa ou nome, hora, "SEM CEBOLA" em maiúsculas, adicionais com "MAIS" e a observação. Sem preço, telefone nem endereço
2. **Via do cliente:** nome da loja, número, data e hora, itens com adicionais e valores, a taxa de entrega, total, forma de pagamento e troco; na entrega, nome, telefone e endereço, e "RECEBER R$ 51,00" bem grande se ainda não foi pago. No fim, "Este papel não é documento fiscal"
Depois de registrar um pedido, o aviso traz "Ver cupom"; o pedido na fila tem o mesmo botão. Na janela: "Cupom do cliente" ou "Via da cozinha", "Imprimir" e "Fechar". Nada é impresso sozinho. Uma falha de impressão nunca impede a venda nem registra o pedido de novo
Proof: `frontend/tests/telas/cupom.spec.ts` confere o texto linha por linha das duas vias, com nome comprido, 30 itens, troco e entrega a receber; a largura; que a cozinha não recebe dado do cliente; que ver e imprimir não chamam a API de novo; e guarda as fotos `docs/telas/cupom-cozinha.png` e `docs/telas/cupom-cliente.png`
Don't: imprimir sozinho, escolher impressora (quando houver uma); nota fiscal; logo; gaveta de dinheiro; programa instalado no computador; QR Code; mudar a API, o `DESIGN.md`, o `theme.css`, o `regras.ts` ou o `factory/`
Expected risk: `high` é previsto: linhas de testes da venda e da fila mudam
Size: under 700 lines
