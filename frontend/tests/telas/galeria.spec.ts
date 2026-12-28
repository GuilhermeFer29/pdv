import { readFileSync } from 'node:fs';
import { expect, test, type Locator } from '@playwright/test';
import { abrirTela, conferirRegrasDoDesign, emRgb } from './regras';

const DESIGN = readFileSync('../DESIGN.md', 'utf8');
// The name in CSS of each measure of a component of DESIGN.md. The padding is read on one side only.
const NO_CSS: Record<string, string> = {
  backgroundColor: 'background-color',
  textColor: 'color',
  rounded: 'border-radius',
  height: 'height',
  padding: 'padding-left',
  fontSize: 'font-size',
  fontWeight: 'font-weight',
};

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
  const pecas = {
    'button-primary': page.getByRole('button', { name: 'Salvar produto' }),
    'button-receive': page.getByRole('button', { name: 'Receber R$ 51,00' }),
    'button-secondary': page.getByRole('button', { name: 'Ver fila (6)' }),
    'button-danger': page.getByRole('button', { name: 'Cancelar pedido 48' }),
    'badge-ok': page.getByText('Preparando'),
    'badge-ready': page.getByText('Pronto'),
    'badge-late': page.getByText('Atrasado'),
    'badge-low': page.getByText('Acabando'),
    'badge-out': page.getByText('Esgotado'),
    'text-field': page.getByLabel('Nome do produto'),
    card: page.locator('section').first(),
  };

  for (const [nome, peca] of Object.entries(pecas)) {
    const componente = bloco(nome);
    const letra = bloco(componente.typography?.replace(/^\{typography\.|\}$/g, '') ?? '');
    for (const [medida, valor] of Object.entries({ ...componente, ...letra })) {
      const propriedade = NO_CSS[medida];
      if (propriedade) await expect(peca, `${nome}: ${medida}`).toHaveCSS(propriedade, noNavegador(valor));
    }
  }
});

test('o campo tem o rótulo em cima, ligado a ele, e o erro escrito embaixo', async ({ page }) => {
  const campo = page.getByLabel('Telefone');
  const topo = async (peca: Locator) => (await peca.boundingBox())!.y;

  await expect(campo).toHaveAttribute('aria-invalid', 'true');
  await expect(campo).toHaveAccessibleDescription('Digite o número com DDD.');
  expect(await topo(page.getByText('Telefone'))).toBeLessThan(await topo(campo));
  expect(await topo(page.getByText('Digite o número com DDD.'))).toBeGreaterThan(await topo(campo));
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
