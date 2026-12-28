# Order: texto com meio par de caracteres é recusado em qualquer campo

Who hurts: o atendente e o dono: um texto estragado guardado numa lista (como um botão de observação do produto) derruba a listagem inteira da loja, porque a resposta não consegue ser escrita. Achado na revisão do pedido 09
Now: o tipo `Texto` de `backend/app/schemas/base.py` recusa o caractere nulo. Meio par de caracteres (um "surrogate" sozinho) só é recusado quando o campo é um texto solto; dentro de uma lista ele passa e é guardado
Want: `Texto` recusa também o texto que não pode ser escrito em UTF-8, em qualquer lugar onde for usado: campo solto, item de lista ou valor dentro de outro formato. Acentos e emojis continuam aceitos
Proof: `backend/tests/test_texto.py` confere a recusa no texto solto e dentro de lista, a recusa do caractere nulo e que acento e emoji passam
Don't: mudar rotas, tabelas ou outros formatos
Size: under 40 lines
