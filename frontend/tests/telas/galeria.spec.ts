import { readFileSync } from 'node:fs';
import { expect, test, type Locator } from '@playwright/test';
import { abrirTela, conferirRegrasDoDesign, emRgb } from './regras';

const DESIGN = readFileSync('../DESIGN.md', 'utf8');
// The name in CSS of each measure of a component of DESIGN.md.
const DE_LETRA = { textColor: 'color', fontSize: 'font-size', fontWeight: 'font-weight' };
// A piece with a fixed height has the padding read on one side; where the padding makes the height, it is read on the four sides.
const NO_CSS: Record<string, string> = { ...DE_LETRA, backgroundColor: 'background-color', rounded: 'border-radius', height: 'height', padding: 'padding-left' };
const POR_INTEIRO = { ...NO_CSS, padding: 'padding' };
// DESIGN.md writes a border as a line: the color is the background of the line and the width is its height.
const DE_BORDA = { backgroundColor: 'border-color', height: 'border-width' };

/** One block of the front matter of DESIGN.md, such as "colors" or "button-receive", as names and values. */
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

test.beforeEach(({ page }) => abrirTela(page, '/galeria'));

test('a galeria cumpre as regras do design', async ({ page }) => {
  await conferirRegrasDoDesign(page);
});

test('cada peça tem as cores e as medidas do seu componente no DESIGN.md', async ({ page }) => {
  const botao = (nome: string) => page.getByRole('button', { name: nome });
  const salvar = botao('Salvar produto');
  const receber = botao('Receber R$ 51,00');
  const verFila = botao('Ver fila (6)');
  const cancelar = botao('Cancelar pedido 48');
  // The pieces of the sale, further down the gallery, repeat the words of the badges: each badge is looked for in its own card.
  const selo = (texto: string) => page.locator('section', { has: page.getByRole('heading', { name: 'Selos' }) }).getByText(texto);
  const neutro = selo('Balcão');
  const campo = page.getByLabel('Nome do produto');
  const cartao = page.locator('section').first();
  const segurar = async (peca: Locator) => {
    await peca.hover();
    await page.mouse.down();
  };
  // [component of DESIGN.md, piece of the gallery, the measures to compare]. A component called "-pressed" is read with the mouse held down.
  const pecas: [string, Locator, Record<string, string>?][] = [
    ['button-primary', salvar],
    ['button-primary-pressed', salvar],
    ['button-receive', receber],
    ['button-primary-pressed', receber],
    ['button-secondary', verFila],
    ['field-outline', verFila, DE_BORDA],
    ['button-danger', cancelar],
    ['button-danger-pressed', cancelar],
    ['badge-ok', selo('Preparando'), POR_INTEIRO],
    ['badge-ready', selo('Pronto'), POR_INTEIRO],
    ['badge-late', selo('Atrasado'), POR_INTEIRO],
    ['badge-low', selo('Acabando'), POR_INTEIRO],
    ['badge-out', selo('Esgotado'), POR_INTEIRO],
    // DESIGN.md has no neutral badge: it is a badge with the colors of the muted text of the page and the line that divides blocks.
    ['page-muted', neutro],
    ['divider', neutro, DE_BORDA],
    ['badge-ok', neutro, { rounded: 'border-radius', padding: 'padding' }],
    ['text-field', campo],
    ['field-outline', campo, DE_BORDA],
    ['field-error', page.getByRole('alert'), DE_LETRA],
    ['field-error', page.getByLabel('Telefone'), { textColor: 'border-color' }], // the field in error has the border in the color of its error
    ['card', cartao, POR_INTEIRO],
    ['divider', cartao, DE_BORDA],
  ];

  for (const [nome, peca, comparar = NO_CSS] of pecas) {
    const componente = bloco(nome);
    const letra = componente.typography ? bloco(componente.typography.replace(/^\{typography\.|\}$/g, '')) : {};
    const apertado = nome.endsWith('-pressed');
    if (apertado) await segurar(peca);
    for (const [medida, valor] of Object.entries({ ...componente, ...letra })) {
      const propriedade = comparar[medida];
      if (propriedade) await expect(peca, `${nome}: ${medida}`).toHaveCSS(propriedade, noNavegador(valor));
    }
    if (apertado) await page.mouse.up();
  }

  // Without a component in DESIGN.md: the secondary button pressed takes the soft highlight, the hint of an empty field
  // is written in the muted text color, and a button that is off fades to half.
  await segurar(verFila);
  await expect(verFila, 'botão secundário apertado').toHaveCSS('background-color', noNavegador('{colors.highlight}'));
  await page.mouse.up();
  expect(await page.getByPlaceholder('Nome e sobrenome').evaluate((el) => getComputedStyle(el, '::placeholder').color), 'dica do campo').toBe(noNavegador('{colors.text-muted}'));
  await expect(botao('Fechar caixa')).toBeDisabled();
  await expect(botao('Fechar caixa'), 'botão desligado').toHaveCSS('opacity', '0.5');
});

test('o campo tem o rótulo em cima, ligado a ele, e o erro escrito embaixo', async ({ page }) => {
  const campo = page.getByLabel('Telefone');
  const topo = async (peca: Locator) => (await peca.boundingBox())!.y;

  await expect(campo).toHaveAttribute('aria-invalid', 'true');
  await expect(campo).toHaveAccessibleDescription('Digite o número com DDD.');
  expect(await topo(page.getByText('Telefone'))).toBeLessThan(await topo(campo));
  expect(await topo(page.getByRole('alert'))).toBeGreaterThan(await topo(campo));
});

test('um dígito entre parênteses continua escrito como foi digitado', async ({ page }) => {
  // With the "liga" feature on, "(6)" collapses into a single circled glyph and gets much narrower.
  const larguras = await page.getByRole('button', { name: 'Ver fila (6)' }).evaluate((botao) => {
    const medir = (texto: string) => {
      const trecho = document.createElement('span');
      trecho.textContent = texto;
      botao.append(trecho);
      const { width } = trecho.getBoundingClientRect();
      trecho.remove();
      return width;
    };
    return { junto: medir('(6)'), separado: medir('(') + medir('6') + medir(')') };
  });

  expect(Math.abs(larguras.junto - larguras.separado)).toBeLessThan(1);
});

test('guarda a foto da galeria', async ({ page }) => {
  await page.screenshot({ path: '../docs/telas/galeria.png', fullPage: true, animations: 'disabled' });
});
