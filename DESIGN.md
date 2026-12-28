---
version: "alpha"
name: "PDV Balcão"
description: "Ponto de venda para comércio de bairro, usado com o dedo, em pé e com fila. Fundo claro, tinta pinho, verde para receber e terracota para cancelar."
colors:
  primary: "#1e7540"
  primary-pressed: "#175c32"
  on-primary: "#ffffff"
  danger: "#c83e22"
  danger-pressed: "#a33019"
  on-danger: "#ffffff"
  danger-soft: "#fbe9e4"
  on-danger-soft: "#a33019"
  warning: "#f5b83d"
  on-warning: "#17231c"
  warning-soft: "#fdf1d6"
  on-warning-soft: "#7a4a00"
  background: "#f4f6f0"
  surface: "#ffffff"
  highlight: "#e2f1e2"
  text: "#17231c"
  text-muted: "#3a473f"
  border: "#c4d8c4"
  field-border: "#7c8f80"
  kitchen-background: "#17231c"
  kitchen-surface: "#22322a"
  kitchen-border: "#3f5347"
  kitchen-text: "#f4f6f0"
  kitchen-muted: "#b9c9bc"
  kitchen-ready: "#7fd89d"
  on-kitchen-ready: "#0f1813"
  kitchen-late: "#f5b83d"
  kitchen-danger: "#ff9d85"
typography:
  title:
    fontFamily: "'Rethink Sans', sans-serif"
    fontSize: "24px"
    fontWeight: "700"
    lineHeight: "1.2"
  section:
    fontFamily: "'Rethink Sans', sans-serif"
    fontSize: "20px"
    fontWeight: "600"
    lineHeight: "1.3"
  body:
    fontFamily: "'Rethink Sans', sans-serif"
    fontSize: "16px"
    fontWeight: "400"
    lineHeight: "1.5"
  item:
    fontFamily: "'Rethink Sans', sans-serif"
    fontSize: "17px"
    fontWeight: "600"
    lineHeight: "1.25"
  label:
    fontFamily: "'Rethink Sans', sans-serif"
    fontSize: "14px"
    fontWeight: "500"
    lineHeight: "1.3"
  button:
    fontFamily: "'Rethink Sans', sans-serif"
    fontSize: "17px"
    fontWeight: "600"
    lineHeight: "1.2"
  button-lg:
    fontFamily: "'Rethink Sans', sans-serif"
    fontSize: "20px"
    fontWeight: "700"
    lineHeight: "1.2"
  number:
    fontFamily: "'Chivo Mono', monospace"
    fontSize: "16px"
    fontWeight: "500"
    lineHeight: "1.3"
  number-lg:
    fontFamily: "'Chivo Mono', monospace"
    fontSize: "32px"
    fontWeight: "600"
    lineHeight: "1.1"
    letterSpacing: "-0.04em"
  number-xl:
    fontFamily: "'Chivo Mono', monospace"
    fontSize: "40px"
    fontWeight: "600"
    lineHeight: "1.1"
    letterSpacing: "-0.04em"
  kitchen-number:
    fontFamily: "'Chivo Mono', monospace"
    fontSize: "44px"
    fontWeight: "700"
    lineHeight: "1"
  kitchen-item:
    fontFamily: "'Rethink Sans', sans-serif"
    fontSize: "28px"
    fontWeight: "600"
    lineHeight: "1.25"
  kitchen-note:
    fontFamily: "'Rethink Sans', sans-serif"
    fontSize: "22px"
    fontWeight: "600"
    lineHeight: "1.3"
rounded:
  sm: "6px"
  md: "12px"
  lg: "18px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
  3xl: "48px"
  touch: "48px"
  touch-lg: "64px"
  sidebar: "88px"
  order-panel: "380px"
  queue-bar: "96px"
motion:
  press:
    duration: "100ms"
    delay: "0ms"
    timingFunction: "ease-out"
  panel-enter:
    duration: "200ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(0.2, 0, 0, 1)"
  panel-exit:
    duration: "120ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(0.3, 0, 1, 1)"
components:
  page:
    backgroundColor: "{colors.background}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
  page-muted:
    backgroundColor: "{colors.background}"
    textColor: "{colors.text-muted}"
    typography: "{typography.label}"
  divider:
    backgroundColor: "{colors.border}"
    height: "1px"
  field-outline:
    backgroundColor: "{colors.field-border}"
    height: "1px"
  sidebar-item:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: "64px"
  sidebar-item-active:
    backgroundColor: "{colors.highlight}"
    textColor: "{colors.primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: "64px"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    height: "48px"
    padding: "12px"
  button-primary-pressed:
    backgroundColor: "{colors.primary-pressed}"
    textColor: "{colors.on-primary}"
  button-receive:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button-lg}"
    rounded: "{rounded.md}"
    height: "64px"
    padding: "16px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    height: "48px"
    padding: "12px"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.on-danger}"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    height: "48px"
    padding: "12px"
  button-danger-pressed:
    backgroundColor: "{colors.danger-pressed}"
    textColor: "{colors.on-danger}"
  segmented-option-active:
    backgroundColor: "{colors.text}"
    textColor: "{colors.surface}"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    height: "48px"
  category-tab:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.button}"
    rounded: "{rounded.full}"
    height: "48px"
    padding: "16px"
  category-tab-active:
    backgroundColor: "{colors.highlight}"
    textColor: "{colors.primary}"
    typography: "{typography.button}"
    rounded: "{rounded.full}"
    height: "48px"
    padding: "16px"
  product-tile:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.item}"
    rounded: "{rounded.md}"
    height: "104px"
    padding: "12px"
  product-tile-price:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.number}"
  order-panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    width: "380px"
    padding: "16px"
  order-line:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.item}"
    height: "56px"
  order-line-note:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-muted}"
    typography: "{typography.label}"
  order-total:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.number-lg}"
  text-field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    height: "48px"
    padding: "12px"
  field-error:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.danger-pressed}"
    typography: "{typography.label}"
  amount-display:
    backgroundColor: "{colors.background}"
    textColor: "{colors.text}"
    typography: "{typography.number-xl}"
    rounded: "{rounded.md}"
    padding: "16px"
  keypad-key:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.number-lg}"
    rounded: "{rounded.md}"
    height: "64px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "24px"
  table-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    height: "56px"
  table-number:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.number}"
  badge-ok:
    backgroundColor: "{colors.highlight}"
    textColor: "{colors.primary}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "8px"
  badge-ready:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "8px"
  badge-late:
    backgroundColor: "{colors.warning}"
    textColor: "{colors.on-warning}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "8px"
  badge-low:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.on-warning-soft}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "8px"
  badge-out:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.on-danger-soft}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "8px"
  queue-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.number}"
    rounded: "{rounded.md}"
    height: "72px"
    padding: "12px"
  kitchen-page:
    backgroundColor: "{colors.kitchen-background}"
    textColor: "{colors.kitchen-text}"
    typography: "{typography.kitchen-item}"
    padding: "16px"
  kitchen-card:
    backgroundColor: "{colors.kitchen-surface}"
    textColor: "{colors.kitchen-text}"
    typography: "{typography.kitchen-item}"
    rounded: "{rounded.lg}"
    padding: "16px"
  kitchen-divider:
    backgroundColor: "{colors.kitchen-border}"
    height: "1px"
  kitchen-order-number:
    backgroundColor: "{colors.kitchen-surface}"
    textColor: "{colors.kitchen-text}"
    typography: "{typography.kitchen-number}"
  kitchen-elapsed:
    backgroundColor: "{colors.kitchen-surface}"
    textColor: "{colors.kitchen-muted}"
    typography: "{typography.kitchen-note}"
  kitchen-elapsed-late:
    backgroundColor: "{colors.kitchen-surface}"
    textColor: "{colors.kitchen-late}"
    typography: "{typography.kitchen-note}"
  kitchen-removal:
    backgroundColor: "{colors.kitchen-surface}"
    textColor: "{colors.kitchen-danger}"
    typography: "{typography.kitchen-note}"
  kitchen-button-ready:
    backgroundColor: "{colors.kitchen-ready}"
    textColor: "{colors.on-kitchen-ready}"
    typography: "{typography.button-lg}"
    rounded: "{rounded.md}"
    height: "64px"
---

# PDV Balcão

## Overview

Sistema de venda para comércio de bairro. A primeira loja é uma lanchonete em que **uma pessoa só** atende o balcão e o WhatsApp, com mais de 100 pedidos por dia. Ela usa a tela em pé, com o dedo, olhando para o cliente. O desenho serve a essa pessoa antes de servir ao dono.

Três ideias decidem quase tudo:

1. **O próximo toque é óbvio.** Cada tela tem um único botão verde grande.
2. **A fila nunca some.** Quem vende também acompanha os pedidos, então a fila fica na mesma tela da venda.
3. **Cor é informação.** Verde, amarelo e terracota têm um significado cada, em todas as telas e em todas as lojas.

O estilo vem do Botanical Grocer Ledger: tinta pinho no lugar do preto, bordas finas, cartões brancos e números em letra de largura fixa. O fundo passou de menta para quase branco, porque o sistema atende qualquer tipo de comércio e a menta em tela cheia lembra hortifrúti.

## Colors

### O significado de cada cor

| Cor | Significa | Nunca usar para |
|---|---|---|
| **Verde** `primary` | Receber, confirmar, pronto, estoque em dia | Enfeite, título, link solto |
| **Amarelo** `warning` | Atrasado, acabando | Botão |
| **Terracota** `danger` | Cancelar, remover, esgotado, valor que falta | Promoção ou destaque |
| **Pinho** `text` | Texto e opção selecionada | Aviso |
| **Menta** `highlight` | Item ativo do menu e destaque suave | Fundo da tela inteira |

A cor nunca aparece sozinha. Todo estado tem também uma palavra ou um ícone, porque verde e terracota se confundem para parte das pessoas.

### Paleta clara: venda, cadastros e relatórios

- **Fundo** `#f4f6f0`, **superfície** `#ffffff` e **destaque** `#e2f1e2`.
- **Texto** `#17231c` e **texto secundário** `#3a473f`.
- **Verde** `#1e7540`, e `#175c32` quando pressionado. É mais escuro que o original (`#258a4c`), que com texto branco dava contraste de 4,36.
- **Terracota** `#c83e22`, e `#a33019` quando pressionada. Em avisos suaves, fundo `#fbe9e4`.
- **Amarelo** `#f5b83d`, sempre com texto pinho. Em avisos suaves, fundo `#fdf1d6` com texto `#7a4a00`.
- **Borda decorativa** `#c4d8c4` separa blocos. **Borda de campo** `#7c8f80` contorna tudo que recebe digitação, porque a decorativa é clara demais para isso.

### Paleta escura: só a tela da cozinha

- **Fundo** `#17231c`, **cartão** `#22322a` e **divisória** `#3f5347`.
- **Texto** `#f4f6f0` e **secundário** `#b9c9bc`.
- **Pronto** `#7fd89d`, **atrasado** `#f5b83d` e **"sem"** (ingrediente retirado) `#ff9d85`.

### Contraste medido

Todo texto tem pelo menos 4,5:1. Na cozinha, o texto principal tem mais de 12:1. Bordas de campo e foco têm pelo menos 3:1. Uma cor nova só entra depois de medida.

### O que a loja pode mudar

O nome e o logo, no topo do menu e no cupom. As cores não mudam por loja: se uma escolhesse vermelho para "Receber", o significado se perderia.

## Typography

- **Rethink Sans** em todo o texto.
- **Chivo Mono** em todo número que alguém compara: preço, total, quantidade, saldo, horário e número do pedido. A largura fixa alinha as casas decimais.

| Uso | Token | Tamanho |
|---|---|---|
| Título da tela | `title` | 24 px |
| Título de bloco | `section` | 20 px |
| Nome de produto e de item | `item` | 17 px |
| Texto e campos | `body` | 16 px |
| Rótulo e selo | `label` | 14 px, o menor tamanho permitido |
| Preço em lista | `number` | 16 px |
| Total do pedido | `number-lg` | 32 px, com as letras mais juntas |
| Valor sendo digitado | `number-xl` | 40 px |
| Pedido na cozinha | `kitchen-item` | 28 px, para ler a dois metros |

As duas fontes são livres (SIL Open Font License) e ficam no próprio sistema, sem carregar do Google. Só a primeira letra da frase é maiúscula. Nada em caixa alta.

**Desligue a função `liga` da Rethink Sans.** Com ela ligada, a fonte troca um dígito entre parênteses por um número dentro de círculo: "Combo (2)" vira "Combo ②". A regra fica na declaração da fonte (`@font-face`), porque o atalho `font` do CSS desfaz a mesma regra quando ela é posta no `body`.

## Layout

### Tela de referência

A medida de partida é **1366 × 768**, comum em computador de balcão. O sistema também funciona em tablet deitado (1024 px) e, para consulta, em celular (360 px).

### Estrutura da venda

```text
┌──────┬───────────────────────────────────────────┬───────────────────┐
│ MENU │ Balcão  Retirada  Entrega      [ Buscar ] │ Pedido 48         │
│ 88px ├───────────────────────────────────────────┤ Cliente           │
│      │ Categorias                                │                   │
│ Venda├───────────────────────────────────────────┤ Itens             │
│ Fila │                                           │ (rola)            │
│ Estoq│ Produtos                                  │                   │
│ Clien│ blocos de 104 px de altura                │                   │
│ Caixa│ 5 colunas em 1366 px                      │ Total             │
│      │                                           │ [ Receber R$ 51 ] │
│      ├───────────────────────────────────────────┤ 380px             │
│      │ Fila: sempre visível, 96px                │                   │
└──────┴───────────────────────────────────────────┴───────────────────┘
```

- **O pedido fica à direita e o botão de receber no canto inferior direito**, sempre no mesmo lugar. A mão aprende a posição.
- **Só a lista de itens e a de produtos rolam.** Total, botão de receber e fila ficam fixos.
- **Cadastros e relatórios** usam uma coluna de até 960 px, com a ação principal no rodapé fixo.
- **No tablet**, o pedido encolhe para 320 px, os produtos passam a 3 colunas e os cartões da fila mostram só o número e o estado.
- **No celular**, produtos e pedido viram duas telas, com o total fixo embaixo.

### Medidas

- Base de 4 px: 4, 8, 12, 16, 24, 32 e 48.
- **Todo alvo de toque tem pelo menos 48 × 48 px**, com 8 px de distância do vizinho. "Receber", teclado numérico e "Pronto" têm 64 px.
- Remover um item e receber nunca ficam lado a lado.

## Elevation & Depth

Sem sombra na tela de trabalho. Os blocos se separam por borda de 1 px `border` e pela diferença entre fundo e superfície. Só janela sobreposta tem sombra, `0 8px 32px rgb(23 35 28 / 0.18)`, com o fundo escurecido em 40%.

## Shapes

- **6 px** em campos.
- **12 px** em botões, blocos de produto e teclas.
- **18 px** em cartões e janelas.
- **Arredondado por inteiro** só em selos e categorias.

## Motion & Micro-interaction

- **Toque:** a cor muda em até 100 ms. É a confirmação de que o sistema ouviu.
- **Painel:** entra em 200 ms e sai em 120 ms.
- **Pedido novo na cozinha:** o cartão aparece com um som curto e a borda verde por 3 segundos.
- **Valores não têm contagem animada.** O total troca na hora.
- Com `prefers-reduced-motion`, tudo aparece sem transição.

## Voice & Content Strategy

- **Botões dizem o que vai acontecer:** "Receber R$ 51,00", "Cancelar pedido 48", "Fechar caixa". Nunca "OK" ou "Confirmar" sozinhos.
- **Erros dizem o que houve com o dinheiro e o próximo passo:** "O pagamento não foi registrado. Toque em Receber de novo."
- **Vazio ensina:** "Nenhum pedido na fila. O próximo aparece aqui."
- **Dinheiro:** sempre `R$ 1.234,56`. Quantidade com unidade: `12 un`, `1,250 kg`.
- **Tempo na fila:** em minutos inteiros, "8 min".
- **Tratamento:** direto, sem jargão. "Tirar dinheiro do caixa (sangria)" na primeira vez, "Sangria" no menu.

## Components

### Venda

- **Bloco de produto:** nome em até duas linhas e preço embaixo. Um toque adiciona; se houver escolha obrigatória, abre a janela de adicionais. Com estoque baixo, selo "Acabando". Esgotado fica apagado, com selo "Esgotado", e o toque explica o motivo. Foto é opcional e nunca empurra o preço.
- **Categorias:** uma linha só. As que não couberem rolam para o lado. A primeira é "Mais vendidos", montada pelo próprio sistema.
- **Tipo de pedido:** Balcão, Retirada e Entrega. A opção ativa fica em pinho, porque não é uma ação e não pode competir com o verde.
- **Linha do pedido:** quantidade, nome, observações embaixo e valor à direita. Tocar na linha abre quantidade, adicionais e remover.
- **Cliente:** campo de telefone. Com 4 dígitos já sugere clientes. Ao escolher, mostra endereço e o botão "Repetir último pedido".
- **Receber:** o botão mostra o valor. Fica desligado, com o motivo escrito, enquanto o pedido estiver vazio.
- **Receber depois:** em Retirada e Entrega, um botão secundário acima do verde envia o pedido para a cozinha sem pagamento. O pedido fica marcado como "A receber" na fila e no caixa.

### Pagamento

- Janela com o total no alto e as formas de pagamento em botões neutros de 64 px.
- **Um toque fecha a venda** nas formas mais usadas: "Dinheiro exato", "Pix", "Débito" e "Crédito". Assim um lanche comum sai em três toques: produto, "Receber" e a forma.
- **Dinheiro com troco:** abre o teclado numérico, com atalhos das notas mais prováveis (para R$ 51,00: 55, 60 e 100) e o troco em `number-xl`. O verde aparece só no botão "Concluir".
- **Forma errada:** pode ser corrigida no pedido até o fechamento do caixa.
- **Dividido:** cada parte vira uma linha, e "Falta R$ 20,00" fica em terracota até zerar.

### Fila e cozinha

- **Fila na venda:** cartões com número, tipo, minutos e estado. Tocar abre o pedido. "Pronto" fica em verde cheio e "Atrasado", em amarelo.
- **Ordem da fila na venda:** primeiro os prontos, porque alguém precisa entregar, depois os atrasados e depois os mais antigos. A barra mostra os que couberem e termina sempre no botão "Ver fila (6)", com o total de pedidos abertos.
- **Atrasado** começa em 15 minutos, e cada loja muda esse tempo.
- **Cartão da cozinha:** número grande, minutos, itens e observações. O que **tirar** aparece em terracota claro com a palavra "sem", e o que **acrescentar** aparece com "mais". O botão "Pronto" ocupa a largura toda.
- **Desfazer:** depois de "Pronto", o cartão mostra "Desfazer" por 5 segundos.

### Estoque

- **Medidor:** barra de 8 px com a quantidade escrita ao lado. Verde acima do mínimo, amarelo abaixo e terracota em zero.
- **Entrada, perda e contagem** são três botões separados, cada um com o seu formulário curto.

### Caixa

- **Fechamento:** a pessoa digita o que contou antes de ver o esperado. Só depois aparece a diferença, com sinal e palavra: "Sobrou R$ 2,00" ou "Faltou R$ 5,00".

### Formulários e janelas

- Rótulo sempre visível acima do campo e erro escrito abaixo.
- **Foco:** contorno de 3 px em `text`, com 2 px de distância. Na cozinha, em `kitchen-text`.
- **Cancelar pedido** e outras ações sem volta pedem o motivo e repetem o que será cancelado.

### Teclado

Toda venda pode ser feita sem o dedo: **F2** busca produto, **F4** vai para o cliente, **F9** recebe e **Esc** fecha a janela. O leitor de código de barras funciona como um teclado e adiciona o produto de qualquer ponto da tela de venda.

### Impressão térmica de 80 mm

- Preto no branco, sem depender de cor, com 48 caracteres por linha.
- **Via da cozinha:** número do pedido e itens em tamanho dobrado, "SEM CEBOLA" em maiúsculas. É a única exceção à regra de caixa alta, porque o papel não tem cor.
- **Via do cliente:** logo, itens, total, forma de pagamento e troco.

## Do's and Don'ts

- **Faça:** mantenha um só botão verde cheio por tela.
- **Faça:** escreva o estado junto da cor.
- **Faça:** alinhe valores à direita, em Chivo Mono.
- **Faça:** teste cada tela nova com o dedo, em 1366 × 768.
- **Não faça:** esconder o total, o botão de receber ou a fila atrás de rolagem.
- **Não faça:** usar verde ou terracota para enfeitar.
- **Não faça:** criar tela que dependa de passar o mouse por cima.
- **Não faça:** usar texto menor que 14 px.
- **Não faça:** abrir uma janela sobre outra.

<!--
Baseado em Botanical Grocer Ledger, de https://designmd.app.br/library/botanical-grocer-ledger
Origem: https://github.com/ln-dev7/landing-pages, licença MIT, copyright (c) 2026 LN (https://lndev.me).
Texto da licença em docs/licencas/botanical-grocer-ledger.txt.
-->
