# Order: mostrar e ler dinheiro e quantidade sem erro de centavo

Who hurts: o atendente e o dono, em toda tela que mostra preço, total, troco ou estoque: um centavo errado na tela vira diferença no caixa
Now: o site não tem como mostrar nem ler dinheiro; cada tela teria de formatar por conta própria
Want: `frontend/src/formato.ts` com `formatarDinheiro` (centavos inteiros para "R$ 1.234,56"; negativo como "-R$ 5,00"), `formatarQuantidade` (milésimos inteiros para "12 un" ou "1,250 kg"), `lerDinheiro` (o que a pessoa digita, como "12,50", "12.50", "1.234,56" ou "R$ 12", para centavos) e `lerQuantidade` (para milésimos). O que não é valor devolve `null`; número que não é inteiro é erro, porque dinheiro nunca é fração. A pessoa digita até 9 algarismos antes da vírgula. Em quantidade, ponto seguido de três algarismos é recusado quando poderia ser milhar ("1.250"; "0.500" não, porque começa com zero), porque tanto pode ser mil duzentos e cinquenta quanto um e um quarto: a pessoa digita "1250" ou "1,250"
Proof: `frontend/tests/unidade/formato.test.ts` confere cada formato, cada leitura, cada recusa e que 0,10 + 0,20 dá exatamente 0,30
Don't: criar telas ou peças; fazer conta de total, troco ou desconto (as contas ficam na API)
Size: under 140 lines
