import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** "#1e7540" the way the browser writes it: "rgb(30, 117, 64)". */
export const emRgb = (cor: string): string => `rgb(${[1, 3, 5].map((inicio) => parseInt(cor.slice(inicio, inicio + 2), 16)).join(', ')})`;

// The theme is read here, in Node, and handed to the page: the browser only knows what it painted.
const TEMA = readFileSync('src/styles/theme.css', 'utf8');
const CORES = [...TEMA.matchAll(/#[0-9a-f]{6}\b/gi)].map(([cor]) => emRgb(cor));
const FONTES = [...new Set([...TEMA.matchAll(/--font-[\w-]+: "([^"]+)"/g)].map(([, fonte]) => fonte))];

/** Opens a screen and waits for it to be drawn with the fonts of the theme, so no check and no picture sees the fallback font. */
export async function abrirTela(page: Page, caminho: string) {
  await page.goto(caminho);
  await page.locator('#raiz > *').first().waitFor();
  await page.evaluate(() => Promise.all([...document.fonts].map((fonte) => fonte.load())));
}

/** The rules of DESIGN.md that every screen has to keep. */
export async function conferirRegrasDoDesign(page: Page) {
  const pequenos = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea')]
      .filter((el) => el.checkVisibility())
      .map((el) => ({ nome: (el.textContent || el.getAttribute('aria-label') || el.localName).trim().slice(0, 40), caixa: el.getBoundingClientRect() }))
      .filter(({ caixa }) => caixa.width < 48 || caixa.height < 48)
      .map(({ nome, caixa }) => `${nome}: ${Math.round(caixa.width)}x${Math.round(caixa.height)}`),
  );
  expect(pequenos, 'alvos de toque menores que 48 px').toEqual([]);

  const miudos = await page.evaluate(() => {
    // What a field shows is not a text of the page, so the fields are listed by hand.
    const comTexto = new Set<Element>(document.querySelectorAll('input, select, textarea'));
    const textos = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let texto = textos.nextNode(); texto; texto = textos.nextNode()) {
      if (texto.parentElement && texto.textContent?.trim()) comTexto.add(texto.parentElement);
    }
    return [...comTexto]
      .filter((el) => el.checkVisibility() && parseFloat(getComputedStyle(el).fontSize) < 14)
      .map((el) => `<${el.localName}> ${el.textContent?.trim().slice(0, 30)}: ${getComputedStyle(el).fontSize}`);
  });
  expect(miudos, 'textos menores que 14 px').toEqual([]);

  const familias = await page.evaluate(() => [...new Set([document.body, ...document.body.querySelectorAll('*')].map((el) => getComputedStyle(el).fontFamily.split(',')[0]?.replace(/['"]/g, '').trim() ?? ''))]);
  expect(familias.filter((familia) => !FONTES.includes(familia)), 'fontes fora do tema').toEqual([]);

  const coresDeFora = await page.evaluate((tema) => {
    const COM_COR = ['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color', 'box-shadow', 'text-shadow'];
    const achados = new Set<string>();
    for (const el of [document.body, ...document.body.querySelectorAll('*')]) {
      if (!el.checkVisibility()) continue;
      const estilo = getComputedStyle(el);
      for (const propriedade of el instanceof SVGElement ? [...COM_COR, 'fill', 'stroke'] : COM_COR) {
        const valor = estilo.getPropertyValue(propriedade);
        const cores = [...valor.matchAll(/rgba?\(([^)]*)\)/g)].map(([, canais = '']) => canais.split(/[\s,/]+/));
        // Besides colors, a value may only hold the sizes and the words of a shadow. Anything else is a color this check cannot read, such as oklab().
        // A theme color may be partly transparent, as in the shadow of a window; any other color only if it is fully transparent.
        const resto = valor.replace(/rgba?\([^)]*\)/g, '').replace(/-?[\d.]+px|none|inset|[\s,]/g, '');
        const doTema = cores.every(([r, g, b, alfa = '1']) => Number(alfa) === 0 || tema.includes(`rgb(${r}, ${g}, ${b})`));
        if (resto || !doTema) achados.add(`<${el.localName}> ${propriedade}: ${valor}`);
      }
    }
    return [...achados];
  }, CORES);
  expect(coresDeFora, 'cores fora do tema').toEqual([]);

  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations.map((falha) => `${falha.id}: ${falha.nodes.map((no) => no.target.join(' ')).join(' | ')}`), 'acessibilidade').toEqual([]);
}
