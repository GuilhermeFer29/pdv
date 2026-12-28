---
version: "alpha"
name: "Botanical Grocer Ledger"
description: "Painel operacional fresco sobre fundo verde-menta suave, tinta pinho escuro, verde-mercado e alertas terracota com barra lateral estrutural."
colors:
  primary: "#258a4c"
  background: "#e2f1e2"
  surface: "#ffffff"
  text: "#17231c"
  accent: "#c83e22"
  on-primary: "#0B0B0D"
  on-surface: "#17231c"
  on-accent: "#FFFFFF"
typography:
  h1:
    fontFamily: "'Rethink Sans', sans-serif"
    fontSize: "3.75rem"
    fontWeight: "700"
    lineHeight: "1.05"
  body-md:
    fontFamily: "'Rethink Sans', sans-serif"
    fontSize: "1rem"
    fontWeight: "400"
    lineHeight: "1.6"
  label-caps:
    fontFamily: "'Chivo Mono', monospace"
    fontSize: "0.75rem"
    fontWeight: "600"
    letterSpacing: "0.06em"
rounded:
  sm: "6px"
  md: "12px"
  lg: "18px"
spacing:
  sm: "12px"
  md: "24px"
  lg: "48px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: "12px"
  button-secondary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.md}"
    padding: "12px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.lg}"
    padding: "24px"
  page:
    backgroundColor: "{colors.background}"
    textColor: "{colors.text}"
    padding: "24px"
---
## Overview

Painel operacional fresco sobre fundo verde-menta suave, tinta pinho escuro, verde-mercado e alertas terracota com barra lateral estrutural.

- **Categoria:** Dados & Infografico
- **Estilo:** Dashboard, Fresh Organic, Retail Ops
- **Era:** 2026 Meta
- **Base estrutural:** layout de aplicativo com barra lateral fixa, painel principal de estoque em cartões brancos e tabelas monoespaçadas

**Princípios centrais:**
- Fundo menta suave (#e2f1e2) e superfícies brancas puras destacando dados de estoque
- Tinta pinho (#17231c) substituindo preto puro para leitura orgânica de alto contraste
- Verde-mercado (#258a4c) para reposição saudável e terracota (#c83e22) para ruptura
- Rethink Sans + Chivo Mono alinhando SKUs, quantidades e margens

## Colors

- **Fundo (background):** #e2f1e2
- **Superfície (surface):** #ffffff
- **Texto principal (text):** #17231c
- **Primária (primary):** #258a4c (texto sobre primária: #0B0B0D)
- **Acento (accent):** #c83e22 (texto sobre acento: #FFFFFF)
- **Destaque secundário:** #f4f6f0
- **Texto secundário (muted):** #3a473f
- **Borda / filete:** #c4d8c4

## Typography

- **Display:** 'Rethink Sans', sans-serif — hierarquia marcante com tracking ajustado.
- **Corpo:** 'Rethink Sans', sans-serif — base 16px e line-height 1.6 para leitura confortável.
- **Monospace:** 'Chivo Mono', monospace — metadados, índices, códigos e números tabulares.

## Layout

- Contêiner máximo entre 1120px e 1280px com respiro lateral consistente.
- Ritmo de espaçamento: 12px / 24px / 48px.
- Colapso responsivo abaixo de 768px sem overflow horizontal.

## Elevation & Depth

- Sidebar-as-header shell, crisp 1px pine-tinted borders, tabular stock meters, gentle badge transitions.

## Shapes

- Escala de raios: sm 6px, md 12px, lg 18px.

## Components

- **Botão primário:** Usa `{colors.primary}` com texto `{colors.on-primary}`, contraste WCAG AA validado e foco visível por teclado.
- **Botão secundário:** Usa `{colors.accent}` com texto `{colors.on-accent}` e resposta tátil em hover/pressed.
- **Cartões:** Superfície `{colors.surface}`, borda `1px solid #c4d8c4` e raio `{rounded.lg}`.
- **Formulários:** Labels persistentes, mensagens de erro textuais e navegação completa por teclado.

## Do's and Don'ts

- **Faça:** Respeite os tokens de cor, contraste WCAG AA e `prefers-reduced-motion`.
- **Faça:** Mantenha os acentos cromáticos disciplinados para preservar foco visual.
- **Evite:** Misturar fontes display desconexas ou quebrar a escala de raios definida.

## Use Case

Gestão de estoque para varejo independente, ERPs leves, dashboards de supply chain, mercearias e aplicativos de operação física.

## Contexto Histórico

Foge do cinza frio dos ERPs tradicionais trazendo frescor de mercado orgânico (menta #e2f1e2 e pinho #17231c) aliado à disciplina de planilhas monoespaçadas.

<!-- Source: https://designmd.app.br/library/botanical-grocer-ledger · designmd.app -->
