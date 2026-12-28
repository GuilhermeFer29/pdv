import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { abrirTela, conferirRegrasDoDesign, emRgb } from './regras';

// DESIGN.md is read here the same way as in galeria.spec.ts: a test file cannot import another one.
const DESIGN = readFileSync('../DESIGN.md', 'utf8');
const DE_LETRA = { textColor: 'color', fontSize: 'font-size', fontWeight: 'font-weight' };
// A piece with a fixed height has the padding read on one side; POR_INTEIRO reads it on the four sides.
const NO_CSS: Record<string, string> = { ...DE_LETRA, backgroundColor: 'background-color', rounded: 'border-radius', height: 'height', padding: 'padding-left' };
const POR_INTEIRO = { ...NO_CSS, padding: 'padding' };
// DESIGN.md writes a border as a line: the color is the background of the line and the width is its height.
const DE_BORDA = { backgroundColor: 'border-color', height: 'border-width' };

/** One block of the front matter of DESIGN.md, such as "colors" or "product-tile", as names and values. */
function bloco(nome: string): Record<string, string> {
  const [, linhas] = DESIGN.match(new RegExp(`^ *${nome}:\\n((?: +[\\w-]+: ".*"\\n)+)`, 'm')) ?? [];
  if (!linhas) throw new Error(`O DESIGN.md não tem o bloco ${nome}`);
  return Object.fromEntries([...linhas.matchAll(/([\w-]+): "(.*)"/g)].map(([, chave, valor]) => [chave, valor]));
}

/** A value of DESIGN.md the way the browser reports it: "{colors.primary}" becomes "rgb(30, 117, 64)". */
function noNavegador(valor: string): string {
  const [, grupo = '', token = ''] = valor.match(/^\{(\w+)\.([\w-]+)\}$/) ?? [];
  const final = grupo ? (bloco(grupo)[token] ?? '') : valor;
  return final.startsWith('#') ? emRgb(final) : final;
}

/** Compares a piece of the gallery with the measures of a component of DESIGN.md. */
async function conferir(nome: string, peca: Locator, comparar: Record<string, string> = NO_CSS) {
  const componente = bloco(nome);
  const letra = componente.typography ? bloco(componente.typography.replace(/^\{typography\.|\}$/g, '')) : {};
  for (const [medida, valor] of Object.entries({ ...componente, ...letra })) {
    const propriedade = comparar[medida];
    if (propriedade) await expect(peca, `${nome}: ${medida}`).toHaveCSS(propriedade, noNavegador(valor));
  }
}

const grupo = (page: Page, nome: string) => page.getByRole('radiogroup', { name: nome });
const opcao = (doGrupo: Locator, nome: string) => doGrupo.getByRole('radio', { name: nome, exact: true });
// The radio covers its label and draws the border; the label has the colors, the letter and the size.
const rotulo = (doGrupo: Locator, nome: string) => doGrupo.locator('label', { hasText: nome });
const botao = (page: Page, nome: RegExp) => page.getByRole('button', { name: nome });
const toques = (page: Page) => page.getByText(/^Toques nas peças de venda/);
const caixaDe = async (peca: Locator) => (await peca.boundingBox())!;

test.beforeEach(({ page }) => abrirTela(page, '/galeria'));

test('a galeria, com as cinco peças de venda na tela, cumpre as regras do design', async ({ page }) => {
  for (const peca of [grupo(page, 'Tipo de pedido'), grupo(page, 'Categorias'), botao(page, /^X-bacon/), botao(page, /^2 un/), botao(page, /^Pedido 45/)]) await expect(peca).toBeVisible();

  await conferirRegrasDoDesign(page);
});

test('cada peça de venda tem as cores e as medidas do seu componente no DESIGN.md', async ({ page }) => {
  const tipo = grupo(page, 'Tipo de pedido');
  const categorias = grupo(page, 'Categorias');
  const xBacon = botao(page, /^X-bacon/);
  const linha = botao(page, /^2 un/);
  const cartao = botao(page, /^Pedido 45/);
  // [component of DESIGN.md, piece of the gallery, the measures to compare]
  const pecas: [string, Locator, Record<string, string>?][] = [
    ['segmented-option-active', rotulo(tipo, 'Balcão')],
    ['category-tab-active', rotulo(categorias, 'Mais vendidos')],
    ['category-tab', rotulo(categorias, 'Lanches')],
    ['divider', opcao(categorias, 'Lanches'), DE_BORDA],
    // DESIGN.md has no order type that is not chosen: it is a category that is not chosen, with the corner of the chosen order type.
    ['category-tab', rotulo(tipo, 'Retirada'), { ...DE_LETRA, backgroundColor: 'background-color', height: 'height', padding: 'padding-left' }],
    ['segmented-option-active', rotulo(tipo, 'Retirada'), { rounded: 'border-radius' }],
    ['divider', opcao(tipo, 'Retirada'), DE_BORDA],
    ['product-tile', xBacon, POR_INTEIRO],
    ['divider', xBacon, DE_BORDA],
    ['product-tile-price', xBacon.getByText('R$'), DE_LETRA],
    ['badge-low', botao(page, /^X-frango/).getByText('Acabando'), POR_INTEIRO],
    ['badge-out', botao(page, /^Suco/).getByText('Esgotado'), POR_INTEIRO],
    ['order-line', linha],
    ['order-line', botao(page, /^1 un/)], // without a note the line is as tall
    ['divider', linha, { backgroundColor: 'border-bottom-color', height: 'border-bottom-width' }],
    ['order-line-note', linha.getByText('sem cebola'), DE_LETRA],
    ['queue-card', cartao, POR_INTEIRO],
    ['divider', cartao, DE_BORDA],
    ['badge-ready', cartao.getByText('Pronto'), POR_INTEIRO],
    ['badge-late', botao(page, /^Pedido 42/).getByText('Atrasado'), POR_INTEIRO],
    ['badge-ok', botao(page, /^Pedido 46/).getByText('Preparando'), POR_INTEIRO],
  ];
  for (const [nome, peca, comparar] of pecas) await conferir(nome, peca, comparar);
  const [doNome, daNota, doValor] = [await caixaDe(linha.getByText('X-bacon')), await caixaDe(linha.getByText('sem cebola')), await caixaDe(linha.getByText('R$ 44,00'))];
  expect([daNota.x, daNota.y >= doNome.y + doNome.height, doValor.y < doNome.y + doNome.height && doValor.y + doValor.height > doNome.y], 'a observação fica embaixo do nome, na coluna do nome, e o valor na linha do nome').toEqual([doNome.x, true, true]);

  // Without a component in DESIGN.md: the border of a chosen option has the color of its fill or of its text,
  // and every piece that answers a touch takes the soft highlight while the touch lasts, like the secondary button.
  await expect(opcao(tipo, 'Balcão')).toHaveCSS('border-color', noNavegador('{colors.text}'));
  await expect(opcao(categorias, 'Mais vendidos')).toHaveCSS('border-color', noNavegador('{colors.primary}'));
  for (const peca of [xBacon, linha, cartao, rotulo(tipo, 'Retirada'), rotulo(categorias, 'Lanches')]) {
    await peca.hover();
    await page.mouse.down();
    await expect(peca, 'peça apertada').toHaveCSS('background-color', noNavegador('{colors.highlight}'));
    await page.mouse.up();
  }
});

test('o tipo de pedido e a categoria dizem qual opção está escolhida, pelo teclado e pelo toque', async ({ page }) => {
  const grupos = [['Tipo de pedido', ['Balcão', 'Retirada', 'Entrega'], 'segmented-option-active'], ['Categorias', ['Mais vendidos', 'Lanches', 'Bebidas'], 'category-tab-active']] as const;
  for (const [nome, [primeira, segunda, terceira], escolhidaNoDesign] of grupos) {
    const doGrupo = grupo(page, nome);
    // Only the chosen option is marked for a screen reader, and only it has the look of the chosen one.
    const conferirEscolha = async (escolhida: string) => {
      for (const cada of [primeira, segunda, terceira]) {
        await expect(opcao(doGrupo, cada), cada).toBeChecked({ checked: cada === escolhida });
        if (cada !== escolhida) await expect(rotulo(doGrupo, cada), cada).toHaveCSS('background-color', noNavegador('{colors.surface}'));
      }
      await conferir(escolhidaNoDesign, rotulo(doGrupo, escolhida));
    };

    await conferirEscolha(primeira);
    // The arrow keys walk through the options and choose, and the focus goes along.
    await opcao(doGrupo, primeira).focus();
    await page.keyboard.press('ArrowRight');
    await conferirEscolha(segunda);
    await expect(opcao(doGrupo, segunda)).toBeFocused();
    await expect(opcao(doGrupo, segunda), 'contorno do foco').toHaveCSS('outline-width', '3px');
    await page.keyboard.press('Tab');
    await expect(doGrupo.locator(':focus'), 'o grupo inteiro é uma parada só da tecla Tab').toHaveCount(0);
    await opcao(doGrupo, terceira).click();
    await conferirEscolha(terceira);
    await page.keyboard.press('ArrowLeft');
    await conferirEscolha(segunda);
  }
});

test('o bloco esgotado diz o motivo e o toque nele não adiciona', async ({ page }) => {
  const esgotado = botao(page, /^Suco de laranja/);

  // A screen reader finds the tile with the Tab key and hears the reason and that it is off.
  await expect(esgotado).toHaveAccessibleName('Suco de laranja 400 ml R$ 11,00 Esgotado');
  await expect(esgotado).toHaveAttribute('aria-disabled', 'true');
  await esgotado.focus();
  await expect(esgotado).toBeFocused();
  // The name and the price fade to half, as a button that is off, and the badge with the reason does not.
  await expect(esgotado.getByText('Suco de laranja 400 ml')).toHaveCSS('opacity', '0.5');
  await expect(esgotado.getByText('R$')).toHaveCSS('opacity', '0.5');
  await expect(esgotado.getByText('Esgotado')).toHaveCSS('opacity', '1');

  // Every touch of the gallery is written down. With the finger or the keyboard, the sold-out tile never adds and tells the screen each time.
  await botao(page, /^X-bacon/).click();
  await esgotado.click({ force: true });
  await esgotado.press('Enter');
  await esgotado.press('Space');
  await expect(toques(page)).toHaveText('Toques nas peças de venda: X-bacon adicionado, Suco de laranja 400 ml esgotado, Suco de laranja 400 ml esgotado, Suco de laranja 400 ml esgotado');
});

test('todo preço sai de formatarDinheiro e um nome longo não empurra o preço para fora do bloco', async ({ page }) => {
  const precos = [[/^X-bacon/, 'R$ 22,00'], [/^X-frango/, 'R$ 24,00'], [/^Suco/, 'R$ 11,00'], [/^Combo/, 'R$ 39,00'], [/^2 un/, 'R$ 44,00'], [/^1 un/, 'R$ 7,00']] as const;
  for (const [peca, preco] of precos) await expect(botao(page, peca).getByText('R$')).toHaveText(preco);
  // With or without a badge beside it, the price sits at the same height in every tile.
  const alturas = await Promise.all(precos.slice(0, 4).map(async ([peca]) => (await caixaDe(botao(page, peca).getByText('R$'))).y));
  expect(new Set(alturas).size, `altura do preço em cada bloco: ${alturas}`).toBe(1);

  // Found by its price and badge, because the test changes the name.
  const longo = botao(page, /R\$ 39,00 Acabando$/);
  const nome = longo.locator('span').first();
  const respiro = parseFloat(bloco('product-tile').padding ?? '');
  const duasLinhas = 2 * parseFloat(bloco('item').fontSize ?? '') * Number(bloco('item').lineHeight);
  // The name of the gallery, then one with a hundred words and one that is a single endless word.
  for (const exemplo of ['', 'batata frita '.repeat(100), 'X'.repeat(300)]) {
    if (exemplo) await nome.evaluate((el, texto) => { el.textContent = texto; }, exemplo);
    const [doBloco, doNome, doPreco, doSelo] = [await caixaDe(longo), await caixaDe(nome), await caixaDe(longo.getByText('R$')), await caixaDe(longo.getByText('Acabando'))];
    // The name needs more than two lines, shows exactly two and does not spill to the sides.
    expect(await nome.evaluate((el) => [el.scrollHeight > el.clientHeight, el.scrollWidth <= el.clientWidth])).toEqual([true, true]);
    expect(doNome.height).toBeCloseTo(duasLinhas, 0);
    // The price stays below the name and inside the padding of the tile, and the badge inside the tile.
    expect(doPreco.y).toBeGreaterThanOrEqual(doNome.y + doNome.height);
    expect(doPreco.y + doPreco.height).toBeLessThanOrEqual(doBloco.y + doBloco.height - respiro);
    expect(doSelo.x + doSelo.width).toBeLessThanOrEqual(doBloco.x + doBloco.width - respiro);
    expect(doSelo.y + doSelo.height).toBeLessThanOrEqual(doBloco.y + doBloco.height);
  }
});

test('um leitor de tela ouve o cartão da fila e a linha do pedido na ordem em que se leem, e o toque abre', async ({ page }) => {
  const cartao = botao(page, /^Pedido 45/);
  const linha = botao(page, /^2 un/);

  await expect(cartao).toHaveAccessibleName('Pedido 45 Balcão 11 min Pronto');
  await expect(botao(page, /^Pedido 46/)).toHaveAccessibleName('Pedido 46 Ana Souza 8 min Preparando');
  await expect(linha).toHaveAccessibleName('2 un X-bacon sem cebola R$ 44,00');
  await expect(botao(page, /^1 un/)).toHaveAccessibleName('1 un Refrigerante lata R$ 7,00');

  await cartao.click();
  await linha.click();
  await expect(toques(page)).toHaveText('Toques nas peças de venda: pedido 45 aberto, linha de X-bacon aberta');
});

test('um nome sem fim não empurra o valor para fora da linha do pedido nem estica o cartão da fila', async ({ page }) => {
  const painel = parseFloat(bloco('spacing')['order-panel'] ?? '');
  const linha = botao(page, /^2 un/);
  // In the 380 px of the order panel, a name that is one endless word breaks inside its column and the value stays whole, inside the line.
  const quebrou = await linha.getByText('X-bacon').evaluate((el) => { el.textContent = 'X'.repeat(300); return el.scrollWidth <= el.clientWidth; });
  const [daLinha, doValor] = [await caixaDe(linha), await caixaDe(linha.getByText('R$'))];
  expect(quebrou, 'o nome quebra dentro da sua coluna').toBe(true);
  expect(daLinha.width).toBe(painel);
  expect(doValor.x + doValor.width).toBeLessThanOrEqual(daLinha.x + daLinha.width);
  // A long name does not stretch the queue card past that same width, which comes from the theme: it is cut on the screen and whole for a screen reader.
  const comprido = botao(page, /^Pedido 47/);
  await expect(comprido).toHaveAccessibleName('Pedido 47 Maria Aparecida dos Santos Oliveira 3 min Preparando');
  expect((await caixaDe(comprido)).width).toBe(painel);
  expect(await comprido.getByText(/^Maria/).evaluate((el) => [getComputedStyle(el).textOverflow, el.scrollWidth > el.clientWidth])).toEqual(['ellipsis', true]);
});
