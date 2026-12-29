import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { abrirTela, conferirRegrasDoDesign, emRgb } from './regras';
import { guardar, SESSAO } from './simulacao';

// DESIGN.md is read here the same way as in pecas-de-venda.spec.ts: a test file cannot import another one.
const DESIGN = readFileSync('../DESIGN.md', 'utf8');
const DE_LETRA = { textColor: 'color', fontSize: 'font-size', fontWeight: 'font-weight' };
const NO_CSS: Record<string, string> = { ...DE_LETRA, backgroundColor: 'background-color', rounded: 'border-radius', height: 'height', padding: 'padding' };
// DESIGN.md writes a border as a line: the color is the background of the line and the width is its height.
const DE_LINHA = { backgroundColor: 'border-bottom-color', height: 'border-bottom-width' };
const MENU = ['Venda', 'Fila', 'Estoque', 'Clientes', 'Caixa', 'Produtos', 'Loja', 'Relatórios'];

/** One block of the front matter of DESIGN.md, such as "colors" or "table-row", as names and values. */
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

const menu = (page: Page) => page.getByRole('navigation', { name: 'Principal' });
const item = (page: Page, nome: string) => menu(page).getByRole('link', { name: nome, exact: true });
const sair = (page: Page) => menu(page).getByRole('button', { name: 'Sair', exact: true });
const tabela = (page: Page) => page.getByRole('table', { name: 'Produtos' });
const linha = (page: Page, nome: string) => tabela(page).getByRole('row', { name: nome });
const toques = (page: Page) => page.getByText(/^Toques nas peças de cadastro/);
const caixaDe = async (peca: Locator) => (await peca.boundingBox())!;

/** How many pixels of each color the browser painted along the middle of a piece. regras.ts does not see the parts of a <progress>, so this reads the picture. */
async function pintado(page: Page, peca: Locator): Promise<Record<string, number>> {
  return page.evaluate(async (png) => {
    const foto = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const tela = new OffscreenCanvas(foto.width, foto.height).getContext('2d')!;
    tela.drawImage(foto, 0, 0);
    const { data } = tela.getImageData(0, Math.floor(foto.height / 2), foto.width, 1);
    const cores = Array.from({ length: foto.width }, (_, x) => `rgb(${data.slice(x * 4, x * 4 + 3).join(', ')})`);
    return cores.reduce<Record<string, number>>((soma, cor) => ({ ...soma, [cor]: (soma[cor] ?? 0) + 1 }), {});
  }, (await peca.screenshot()).toString('base64'));
}

test.beforeEach(({ page }) => abrirTela(page, '/galeria'));

test('a galeria, com as peças de cadastro na tela, cumpre as regras do design', async ({ page }) => {
  for (const peca of [menu(page), tabela(page), page.locator('progress').first()]) await expect(peca).toBeVisible();
  await conferirRegrasDoDesign(page);
});

test('cada peça de cadastro tem as cores e as medidas do seu componente no DESIGN.md', async ({ page }) => {
  const pao = linha(page, 'Pão de hambúrguer');
  const numeros = [pao.getByText('R$ 1,50'), pao.getByText('20 un'), pao.getByText('30 un')];
  const cabecalho = (nome: string) => tabela(page).getByRole('columnheader', { name: nome });
  // [component of DESIGN.md, piece of the gallery, the measures to compare]
  const pecas: [string, Locator, Record<string, string>?][] = [
    ...MENU.map((nome): [string, Locator] => [nome === 'Estoque' ? 'sidebar-item-active' : 'sidebar-item', item(page, nome)]),
    ['sidebar-item', sair(page)],
    ['table-row', pao],
    ['table-row', pao.getByRole('button'), DE_LETRA],
    ['divider', pao.getByRole('cell').first(), DE_LINHA],
    ...numeros.map((numero): [string, Locator, Record<string, string>] => ['table-number', numero, DE_LETRA]),
    // DESIGN.md has no component for the header of a table nor for the text of an empty list: both take the muted text.
    ['page-muted', cabecalho('Produto'), DE_LETRA],
    ['badge-low', linha(page, 'Queijo').getByText('Acabando')],
    ['badge-out', linha(page, 'Guardanapo').getByText('Esgotado')],
  ];
  for (const [nome, peca, comparar] of pecas) await conferir(nome, peca, comparar);
  await expect(menu(page)).toHaveCSS('width', bloco('spacing').sidebar ?? '');
  await expect(pao.locator('progress')).toHaveCSS('height', DESIGN.match(/\*\*Medidor:\*\* barra de (\d+) px/)?.[1] + 'px');
  // Every number is in the font of the numbers and at the right, and so is the header above it.
  for (const numero of numeros) await expect(numero).toHaveCSS('font-family', /^"?Chivo Mono/);
  for (const peca of [...numeros, cabecalho('Preço'), cabecalho('Mínimo')]) await expect(peca).toHaveCSS('text-align', 'right');
  // Without a component in DESIGN.md: an item and a row take the soft highlight while the touch lasts, like every piece that answers a touch.
  for (const peca of [sair(page), pao]) {
    await peca.hover({ force: true });
    await page.mouse.down();
    await expect(peca, 'peça apertada').toHaveCSS('background-color', noNavegador('{colors.highlight}'));
    await page.mouse.up();
  }
});

test('o menu se percorre só com o teclado, marca o item da tela atual e cada item é um link que também abre em outra aba', async ({ page, context }) => {
  await expect(menu(page)).toContainText('Lanchonete da Praça');
  // Each drawing is different and in the color of its word, and a screen reader hears only the word: the exact names of `item` and `sair` say so.
  const desenhos = await menu(page).locator('svg[aria-hidden="true"]').evaluateAll((todos) => todos.map((el) => [el.innerHTML, getComputedStyle(el).stroke === getComputedStyle(el.parentElement!).color] as const));
  expect([new Set(desenhos.map(([desenho]) => desenho)).size, desenhos.every(([, daCorDoTexto]) => daCorDoTexto)]).toEqual([MENU.length + 1, true]);

  await item(page, 'Venda').focus();
  for (const nome of MENU) {
    await expect(item(page, nome)).toBeFocused();
    await expect(item(page, nome), 'contorno do foco').toHaveCSS('outline-width', '3px');
    // Only the item of the address of the page is marked for a screen reader.
    await (nome === 'Estoque' ? expect(item(page, nome)).toHaveAttribute('aria-current', 'page') : expect(item(page, nome)).not.toHaveAttribute('aria-current'));
    await page.keyboard.press('Tab');
  }
  await expect(sair(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(toques(page)).toHaveText('Toques nas peças de cadastro: sair');

  // The menu is for who is in: without a session every address leads to /entrar.
  await context.route('**/api/eu', (rota) => rota.abort());
  await guardar(page, JSON.stringify(SESSAO));
  await page.reload();
  const [aba] = await Promise.all([context.waitForEvent('page'), item(page, 'Clientes').click({ modifiers: ['ControlOrMeta'] })]);
  await expect(aba).toHaveURL(/\/clientes$/);
  await expect(page).toHaveURL(/\/galeria$/);
  await item(page, 'Fila').press('Enter');
  await expect(page).toHaveURL(/\/fila$/);
});

test('numa tela baixa o nome da loja e o Sair ficam no lugar e só os itens rolam', async ({ page }) => {
  await menu(page).evaluate((el) => { el.style.height = '400px'; });
  await item(page, 'Relatórios').focus();
  const [doMenu, doUltimo, doSair] = [await caixaDe(menu(page)), await caixaDe(item(page, 'Relatórios')), await caixaDe(sair(page))];
  expect((await caixaDe(menu(page).getByText('Lanchonete da Praça'))).y).toBeGreaterThanOrEqual(doMenu.y);
  expect(doUltimo.y + doUltimo.height).toBeLessThanOrEqual(doSair.y);
  expect(doSair.y + doSair.height).toBeLessThanOrEqual(doMenu.y + doMenu.height);
});

test('a linha abre o seu registro com o teclado e com o toque em qualquer ponto dela, e a lista vazia ensina', async ({ page }) => {
  const abrir = (nome: string) => linha(page, nome).getByRole('button');
  // One stop of the Tab key for each row, and a screen reader hears only the name of the product.
  await expect(abrir('Pão')).toHaveAccessibleName('Pão de hambúrguer');
  await abrir('Pão').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(abrir('Batata')).toBeFocused();
  await page.keyboard.press('Space');
  // The touch lands on the price of one row and on the meter of another: each one opens its own record.
  await linha(page, 'Guardanapo').getByText('R$ 4,90').click({ force: true });
  await linha(page, 'Bacon').locator('progress').click({ force: true });
  await expect(toques(page)).toHaveText('Toques nas peças de cadastro: Pão de hambúrguer aberto, Batata palito aberto, Guardanapo aberto, Bacon em fatias aberto');

  await conferir('page-muted', page.getByText('Nenhum cliente cadastrado. O primeiro aparece aqui depois de um pedido para entrega.'), { textColor: 'color' });
  await expect(page.getByRole('table', { name: 'Clientes' })).toHaveCount(0);
});

test('o medidor pinta a barra na cor do estado, até onde o saldo vai, e escreve a quantidade e o estado', async ({ page }) => {
  // [product, quantity, word, color of the bar, how much of it is full]: it is full at three times the minimum, and never shows less than one twelfth.
  const casos = [
    ['Pão', '30 un', '', 'primary', 1 / 2],
    ['Batata', '100,000 kg', '', 'primary', 1],
    ['Queijo', '2,000 kg', 'Acabando', 'warning', 1 / 3],
    ['Guardanapo', '0 un', 'Esgotado', 'danger', 1 / 12],
    ['Bacon', '-1,250 kg', 'Esgotado', 'danger', 1 / 12],
    ['Leite', '6 un', '', 'primary', 1 / 6], // below the minimum, and still green: the state comes from the API, not from the numbers
  ] as const;
  for (const [produto, quantidade, palavra, cor, parte] of casos) {
    const barra = linha(page, produto).locator('progress');
    await expect(linha(page, produto).getByRole('cell').last(), produto).toHaveText(`${quantidade}${palavra}`);
    const [{ width }, pixels] = [await caixaDe(barra), await pintado(page, barra)];
    // The two ends are round, so up to two pixels there are a mix of colors.
    for (const [nome, share] of [[cor, parte], ['border', 1 - parte]] as const) expect(Math.abs((pixels[noNavegador(`{colors.${nome}}`)] ?? 0) - width * share), `${produto}, ${nome}: ${JSON.stringify(pixels)}`).toBeLessThanOrEqual(2);
  }
  // A product that was never counted has no bar and no amount, only the words, in the badge without a state of its own.
  await expect(linha(page, 'Canudo').getByRole('cell').last()).toHaveText('Sem contagem');
  await expect(linha(page, 'Canudo').locator('progress')).toHaveCount(0);
  await conferir('page-muted', linha(page, 'Canudo').getByText('Sem contagem'));
  // A screen reader hears the quantity and the word once: no bar is there for it.
  await expect(tabela(page).getByRole('progressbar')).toHaveCount(0);
});

test('um nome comprido quebra na sua coluna e não empurra os números para fora da tabela', async ({ page }) => {
  const comprida = tabela(page).getByRole('row').nth(3);
  const espaco = tabela(page).locator('..');
  const antes = await caixaDe(espaco);
  // The name of the gallery, of two lines, then one with a hundred words and one that is a single endless word.
  for (const exemplo of ['', 'queijo prato '.repeat(100), 'X'.repeat(300)]) {
    if (exemplo) await comprida.getByRole('button').evaluate((el, texto) => { el.textContent = texto; }, exemplo);
    // The space of the table is the one it had before, so it did not grow with the name, and everything is inside it.
    expect((await caixaDe(espaco)).width).toBe(antes.width);
    for (const peca of [tabela(page), comprida.getByText('R$ 1.234,56'), comprida.getByText('2,000 kg').last(), comprida.getByText('Acabando')]) {
      const { x, width } = await caixaDe(peca);
      expect(x + width).toBeLessThanOrEqual(antes.x + antes.width);
    }
  }
  // On a narrow screen the table scrolls and its card does not get wider than the column. The names stay readable: a common one takes one line, so its row keeps its height, and the long one, up to eight.
  await abrirTela(page, '/galeria');
  for (const width of [768, 360]) {
    await page.setViewportSize({ width, height: 768 });
    expect(await espaco.evaluate((el) => [el.scrollWidth > el.clientWidth, el.closest('section')!.offsetWidth - el.closest('section')!.parentElement!.clientWidth])).toEqual([true, 0]);
    for (const nome of ['Pão de hambúrguer', 'Bacon em fatias']) await conferir('table-row', linha(page, nome), { height: 'height' });
    expect((await caixaDe(comprida)).height, `altura da linha comprida em ${width} px`).toBeLessThanOrEqual(8 * 24 + 8);
  }
});
