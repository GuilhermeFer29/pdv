import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { abrirTela, conferirRegrasDoDesign, emRgb } from './regras';

// DESIGN.md is read here the same way as in pecas-de-venda.spec.ts: a test file cannot import another one.
const DESIGN = readFileSync('../DESIGN.md', 'utf8');
const DE_LETRA = { textColor: 'color', fontSize: 'font-size', fontWeight: 'font-weight' };
const DA_CAIXA = { textColor: 'color', backgroundColor: 'background-color', rounded: 'border-radius', height: 'height', padding: 'padding' };
const NO_CSS: Record<string, string> = { ...DE_LETRA, ...DA_CAIXA };
// DESIGN.md writes a border as a line: the color is the background of the line and the width is its height.
const DE_BORDA = { backgroundColor: 'border-color', height: 'border-width' };
// "Elevation & Depth" of DESIGN.md: the measures, the color and the transparency of the shadow of a window, and how much the screen behind it darkens.
const [, MEDIDAS = '', PINHO = '', ALFA = '', ESCURECIDO = ''] = DESIGN.match(/tem sombra, `([\dpx ]+) (rgb\([\d ]+) \/ ([\d.]+)\)`, com o fundo escurecido em (\d+)%/) ?? [];
// Tailwind writes a theme color with transparency as a mix with transparent in Oklab, and so does this test with the values of DESIGN.md.
const mistura = (cor: string, porCento: number) => `color-mix(in oklab, ${cor} ${porCento}%, transparent)`;
const APAGAR = 'Apagar o último algarismo';

/** One block of the front matter of DESIGN.md, such as "colors" or "keypad-key", as names and values. */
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

/** What the browser reports for a value of CSS, read on an element that exists only for the question. */
const lido = (page: Page, propriedade: string, valor: string) => page.evaluate(([nome = '', escrito = '']) => {
  const sonda = document.body.appendChild(document.createElement('i'));
  sonda.style.setProperty(nome, escrito);
  const resposta = getComputedStyle(sonda).getPropertyValue(nome);
  sonda.remove();
  return resposta;
}, [propriedade, valor]);

const botao = (page: Page, nome: string) => page.getByRole('button', { name: nome, exact: true });
const tecla = (page: Page, nome: string) => page.getByRole('group', { name: 'Teclado numérico' }).getByRole('button', { name: nome, exact: true });
// An AmountDisplay is found by its label: the block around it and, inside the block, the value.
const mostrador = (page: Page, rotulo: string) => page.getByText(rotulo, { exact: true }).locator('..');
const valorDe = (page: Page, rotulo: string) => mostrador(page, rotulo).locator('p').last();
const janela = (page: Page) => page.getByRole('dialog', { name: 'Cancelar pedido 48' });

/** What the screen shows as received and the whole number of cents the keypad handed over. */
async function conferirValor(page: Page, escrito: string, centavos: number) {
  await expect(valorDe(page, 'Recebido')).toHaveText(escrito);
  await expect(page.getByText(/^Centavos entregues pelo teclado/)).toHaveText(`Centavos entregues pelo teclado: ${centavos}`);
}

test.beforeEach(({ page }) => abrirTela(page, '/galeria'));

test('a galeria, com as peças de pagamento na tela, cumpre as regras do design com a janela fechada e com a janela aberta', async ({ page }) => {
  for (const peca of [mostrador(page, 'Recebido'), tecla(page, '00'), botao(page, 'Abrir janela')]) await expect(peca).toBeVisible();
  await expect(janela(page)).toBeHidden();
  await conferirRegrasDoDesign(page);

  await botao(page, 'Abrir janela').click();
  await expect(janela(page)).toBeVisible();
  await conferirRegrasDoDesign(page);
});

test('as regras aceitam a cor do tema com transparência e recusam qualquer cor de fora do tema, com ou sem transparência', async ({ page }) => {
  // "#18231c" is one step of red away from the text color. The last one is the text color in a form the rules do not read.
  const cores = [[mistura(`${PINHO})`, 18), true], [mistura('#18231c', 18), false], [mistura('#18231c', 100), false], ['#18231c2e', false], ['#18231c', false], [`color-mix(in srgb, ${PINHO}) 18%, transparent)`, false]] as const;
  for (const [cor, aceita] of cores) {
    await botao(page, 'Abrir janela').evaluate((peca, sombra) => { peca.style.boxShadow = sombra; }, `${MEDIDAS} ${cor}`);
    const regras = conferirRegrasDoDesign(page);
    await (aceita ? regras : expect(regras, cor).rejects.toThrow('cores fora do tema'));
  }
});

test('cada peça de pagamento tem as cores e as medidas do seu componente no DESIGN.md', async ({ page }) => {
  const teclas = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', APAGAR].map((nome) => tecla(page, nome));
  // [component of DESIGN.md, piece of the gallery, the measures to compare]. The box of the value has the colors, the corner and the padding; the value has the letter.
  const pecas: [string, Locator, Record<string, string>?][] = [
    ['amount-display', mostrador(page, 'Recebido'), DA_CAIXA],
    ['amount-display', valorDe(page, 'Recebido'), DE_LETRA],
    ['page-muted', page.getByText('Recebido', { exact: true }), DE_LETRA],
    ...teclas.flatMap((peca): [string, Locator, Record<string, string>?][] => [['keypad-key', peca], ['divider', peca, DE_BORDA]]),
  ];
  for (const [nome, peca, comparar] of pecas) await conferir(nome, peca, comparar);
  // Every value and every key is in the font of the numbers, the value at the right of its box, and the drawing of the erase key is as tall as a digit.
  for (const peca of [valorDe(page, 'Recebido'), ...teclas]) await expect(peca).toHaveCSS('font-family', /^"?Chivo Mono/);
  await expect(valorDe(page, 'Recebido')).toHaveCSS('text-align', 'right');
  await expect(teclas[11]!.locator('svg')).toHaveCSS('height', bloco('number-lg').fontSize ?? '');
  // Without a component in DESIGN.md: a key takes the soft highlight while the touch lasts, like every piece that answers a touch.
  await teclas[0]!.hover();
  await page.mouse.down();
  await expect(teclas[0]!, 'tecla apertada').toHaveCSS('background-color', noNavegador('{colors.highlight}'));
  await page.mouse.up();

  // DESIGN.md has no component for the window. It is a card over the screen, as wide as the order panel, with the title of a screen,
  // the shadow of "Elevation & Depth" and the screen behind darkened by the same color.
  await botao(page, 'Abrir janela').click();
  await conferir('card', janela(page));
  await conferir('title', janela(page).getByRole('heading'), DE_LETRA);
  await expect(janela(page)).toHaveCSS('width', bloco('spacing')['order-panel'] ?? '');
  const sombra = await lido(page, 'box-shadow', `${MEDIDAS} ${mistura(`${PINHO})`, Number(ALFA) * 100)}`);
  expect(sombra, 'a sombra do DESIGN.md como o navegador a escreve').toMatch(/^oklab\(.+\) 0px 8px 32px 0px$/);
  // Tailwind stacks the shadow after four empty ones, for rings and inner shadows: fully transparent and without size.
  expect((await janela(page).evaluate((el) => getComputedStyle(el).boxShadow)).replaceAll('rgba(0, 0, 0, 0) 0px 0px 0px 0px, ', '')).toBe(sombra);
  expect(await janela(page).evaluate((el) => getComputedStyle(el, '::backdrop').backgroundColor)).toBe(await lido(page, 'background-color', mistura(`${PINHO})`, Number(ESCURECIDO))));
});

test('o teclado junta os algarismos em centavos inteiros, com o toque e com o teclado do computador, e o valor sai de formatarDinheiro', async ({ page }) => {
  await expect(valorDe(page, 'Total')).toHaveText('R$ 51,00');
  await conferirValor(page, 'R$ 0,00', 0);
  for (const nome of ['5', '1', '0', '0']) await tecla(page, nome).click();
  await conferirValor(page, 'R$ 51,00', 5100);
  // Erasing takes one digit away, and "00" types two.
  await tecla(page, APAGAR).click();
  await conferirValor(page, 'R$ 5,10', 510);
  await tecla(page, '00').click();
  await conferirValor(page, 'R$ 510,00', 51000);
  for (let vez = 0; vez < 5; vez += 1) await tecla(page, APAGAR).click();
  // Each key types its own digit.
  for (const algarismo of '123456789') {
    await tecla(page, algarismo).click();
    await conferirValor(page, `R$ 0,0${algarismo}`, Number(algarismo));
    await tecla(page, APAGAR).click();
  }

  // With the focus on any key, the digits and the Backspace of the computer keyboard type too, and Enter and the space bar press the key that has the focus.
  await tecla(page, '7').focus();
  await page.keyboard.type('5100');
  await conferirValor(page, 'R$ 51,00', 5100);
  await page.keyboard.press('Backspace');
  await conferirValor(page, 'R$ 5,10', 510);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await conferirValor(page, 'R$ 510,77', 51077);
  // No sign, no comma and no letter: nothing but a digit enters the value. A shortcut is not a digit, and neither is what is typed in a field of the page.
  await page.keyboard.type('-,.e');
  await page.keyboard.press('Control+9');
  await page.getByLabel('Nome do produto').pressSequentially('12');
  await conferirValor(page, 'R$ 510,77', 51077);
});

test('no valor vazio e no limite de R$ 999.999,99 nenhuma tecla passa da borda', async ({ page }) => {
  // Empty: a zero, "00" and the erase key leave the value empty, never below zero.
  for (const nome of ['0', '00', APAGAR]) {
    await tecla(page, nome).click();
    await conferirValor(page, 'R$ 0,00', 0);
  }
  // At the limit no key types, by touch or by the computer keyboard, and the erase key still works.
  await page.keyboard.type('99999999');
  await conferirValor(page, 'R$ 999.999,99', 99_999_999);
  for (const nome of ['1', '0', '00']) await tecla(page, nome).click();
  await page.keyboard.type('90');
  await conferirValor(page, 'R$ 999.999,99', 99_999_999);
  await tecla(page, APAGAR).click();
  await conferirValor(page, 'R$ 99.999,99', 9_999_999);
  // One place from the limit "00" would pass it: it types both zeros or none. A single zero still fits.
  await tecla(page, '00').click();
  await conferirValor(page, 'R$ 99.999,99', 9_999_999);
  await tecla(page, '0').click();
  await conferirValor(page, 'R$ 999.999,90', 99_999_990);
});

test('a janela prende o foco e o toque, fecha com Esc, com o botão de fechar e com uma ação, e devolve o foco a quem abriu', async ({ page }) => {
  const abrir = botao(page, 'Abrir janela');
  const fechou = page.getByText(/^Vezes em que a janela fechou/);
  await abrir.click();
  // The title is the name of the window, and the focus goes into it.
  await expect(janela(page)).toHaveAccessibleName('Cancelar pedido 48');
  await expect(janela(page).getByRole('heading', { name: 'Cancelar pedido 48' })).toBeVisible();
  await expect(janela(page).getByRole('button', { name: 'Fechar' })).toBeFocused();
  expect(await janela(page).evaluate((el) => el.matches(':modal'))).toBe(true);
  // The Tab key never lands on the page behind: outside the window the focus only rests on the bar of the browser itself, which the page sees as <body>.
  for (let vez = 0; vez < 8; vez += 1) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('dialog')?.localName ?? document.activeElement?.localName)).toMatch(/^(dialog|body)$/);
  }
  // A touch on the page behind does not reach it: the key types nothing and the window stays open.
  await tecla(page, '5').click({ force: true });
  await conferirValor(page, 'R$ 0,00', 0);
  await expect(janela(page)).toBeVisible();

  // Esc closes it, the focus goes back to the button that opened it and whoever uses the window is told once.
  await page.keyboard.press('Escape');
  await expect(janela(page)).toBeHidden();
  await expect(abrir).toBeFocused();
  await expect(fechou).toHaveText('Vezes em que a janela fechou: 1');
  // Opened by the keyboard, since the focus is back: the close button and each action close it the same way.
  for (const [nome, vezes] of [['Fechar', 2], ['Manter pedido', 3], ['Cancelar pedido 48', 4]] as const) {
    await page.keyboard.press('Enter');
    await janela(page).getByRole('button', { name: nome }).click();
    await expect(janela(page)).toBeHidden();
    await expect(abrir).toBeFocused();
    await expect(fechou).toHaveText(`Vezes em que a janela fechou: ${vezes}`);
  }
  // With the window closed the page answers the touch again.
  await tecla(page, '5').click();
  await conferirValor(page, 'R$ 0,05', 5);
});

test('a janela volta quando quem a usa recusa o fechamento, e depois fecha e abre como antes', async ({ page }) => {
  const abrir = botao(page, 'Abrir ocupada: recusa fechar uma vez');
  const fechou = page.getByText(/^Vezes em que a janela fechou/);
  for (const antes of [0, 2]) {
    await abrir.click();
    await page.keyboard.press('Escape');
    // Told once, and the window is there again with the focus inside it.
    await expect(fechou).toHaveText(`Vezes em que a janela fechou: ${antes + 1}`);
    await expect(janela(page).getByRole('button', { name: 'Fechar' })).toBeFocused();
    expect(await janela(page).evaluate((el) => el.matches(':modal'))).toBe(true);

    await page.keyboard.press('Escape');
    await expect(janela(page)).toBeHidden();
    await expect(abrir).toBeFocused();
    await expect(fechou).toHaveText(`Vezes em que a janela fechou: ${antes + 2}`);
  }
});
