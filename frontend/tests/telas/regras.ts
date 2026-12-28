import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** "#1e7540" the way the browser writes it: "rgb(30, 117, 64)". */
export const emRgb = (cor: string): string => `rgb(${[1, 3, 5].map((inicio) => parseInt(cor.slice(inicio, inicio + 2), 16)).join(', ')})`;

// The theme is read here, in Node, and handed to the page: the browser only knows what it painted.
const TEMA = readFileSync('src/styles/theme.css', 'utf8');
const CORES = [...TEMA.matchAll(/#[0-9a-f]{6}\b/gi)].map(([cor]) => emRgb(cor));
const FONTES = [...new Set([...TEMA.matchAll(/--font-[\w-]+: "([^"]+)"/g)].map(([, fonte]) => fonte))];

// What a finger can aim at: the controls of HTML, the roles that act like them and whatever takes the focus of the keyboard.
const PAPEIS = ['button', 'link', 'tab', 'checkbox', 'switch', 'radio', 'menuitem', 'option'];
const TOCAVEIS = ['button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex^="-"])', ...PAPEIS.map((papel) => `[role="${papel}"]`)].join(', ');

/** Opens a screen and waits for it to be drawn with the fonts of the theme, so no check and no picture sees the fallback font. */
export async function abrirTela(page: Page, caminho: string) {
  await page.goto(caminho);
  await page.locator('#raiz > *').first().waitFor();
  await page.evaluate(() => Promise.all([...document.fonts].map((fonte) => fonte.load())));
}

/** The rules of DESIGN.md that every screen has to keep. */
export async function conferirRegrasDoDesign(page: Page) {
  const pequenos = await page.evaluate((tocaveis) =>
    [...document.querySelectorAll<HTMLElement>(tocaveis)]
      .filter((el) => el.checkVisibility())
      .map((el) => ({ nome: (el.textContent || el.getAttribute('aria-label') || el.localName).trim().slice(0, 40), caixa: el.getBoundingClientRect() }))
      .filter(({ caixa }) => caixa.width < 48 || caixa.height < 48)
      .map(({ nome, caixa }) => `${nome}: ${Math.round(caixa.width)}x${Math.round(caixa.height)}`),
    TOCAVEIS,
  );
  expect(pequenos, 'alvos de toque menores que 48 px').toEqual([]);

  const familias = await page.evaluate(() => [...new Set([document.body, ...document.body.querySelectorAll('*')].map((el) => getComputedStyle(el).fontFamily.split(',')[0]?.replace(/['"]/g, '').trim() ?? ''))]);
  expect(familias.filter((familia) => !FONTES.includes(familia)), 'fontes fora do tema').toEqual([]);

  const { miudos, coresDeFora } = await page.evaluate((tema) => {
    const COM_COR = ['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color', 'box-shadow', 'text-shadow'];
    const miudos = new Set<string>();
    const coresDeFora = new Set<string>();
    // A theme color with transparency, as in `shadow-text/18`, is mixed by Tailwind in Oklab and the browser reports it as "oklab(L a b / alpha)".
    // This is the way back to red, green and blue (bottosson.github.io/posts/oklab), exact to the whole number, so it is compared with the theme like any other color.
    const deOklab = ([L = NaN, a = NaN, b = NaN, alfa = 1]: number[]): number[] => {
      const [l = 0, m = 0, s = 0] = [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.291485548 * b].map((eixo) => eixo ** 3);
      const luzes = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
      return [...luzes.map((luz) => Math.round(255 * (luz <= 0.0031308 ? 12.92 * luz : 1.055 * luz ** (1 / 2.4) - 0.055))), alfa];
    };
    for (const el of [document.body, ...document.body.querySelectorAll('*')]) {
      // An element with `display: contents` has no box of its own, but its text is on the screen.
      if (!el.checkVisibility() && getComputedStyle(el).display !== 'contents') continue;
      // What a field shows is not a text of the page, so the fields are named here.
      const escreve = el.matches('input, select, textarea') || [...el.childNodes].some((no) => no.nodeType === Node.TEXT_NODE && no.textContent?.trim());
      // A transform shrinks the letters and keeps the font size. offsetHeight is rounded, so less than 4% is not counted.
      const encolhido = el instanceof HTMLElement && el.offsetHeight ? el.getBoundingClientRect().height / el.offsetHeight : 1;
      // Painted apart from the element: what CSS writes before and after it and the hint of an empty field.
      const partes = ['::before', '::after'].filter((parte) => getComputedStyle(el, parte).content !== 'none').concat(el.hasAttribute('placeholder') ? ['::placeholder'] : []);
      for (const parte of ['', ...partes]) {
        const estilo = getComputedStyle(el, parte);
        const tamanho = parseFloat(estilo.fontSize) * (encolhido < 0.96 ? encolhido : 1);
        if ((parte ? estilo.content !== '""' : escreve) && tamanho < 14) miudos.add(`<${el.localName}>${parte} ${el.textContent?.trim().slice(0, 30)}: ${tamanho.toFixed(1)}px`);
        for (const propriedade of el instanceof SVGElement ? [...COM_COR, 'fill', 'stroke'] : COM_COR) {
          const valor = estilo.getPropertyValue(propriedade);
          const cores = [...valor.matchAll(/(rgba?|oklab)\(([^)]*)\)/g)].map(([, forma, canais = '']) => (forma === 'oklab' ? deOklab(canais.split(/[\s,/]+/).map(Number)) : canais.split(/[\s,/]+/)));
          // Besides colors, a value may only hold the sizes and the words of a shadow. Anything else is a color this check cannot read, such as color().
          // A theme color may be partly transparent, as in the shadow of a window; any other color only if it is fully transparent.
          const resto = valor.replace(/(?:rgba?|oklab)\([^)]*\)/g, '').replace(/-?[\d.]+px|none|inset|[\s,]/g, '');
          const doTema = cores.every(([r, g, b, alfa = '1']) => Number(alfa) === 0 || tema.includes(`rgb(${r}, ${g}, ${b})`));
          if (resto || !doTema) coresDeFora.add(`<${el.localName}>${parte} ${propriedade}: ${valor}`);
        }
      }
    }
    return { miudos: [...miudos], coresDeFora: [...coresDeFora] };
  }, CORES);
  expect(miudos, 'textos menores que 14 px').toEqual([]);
  expect(coresDeFora, 'cores fora do tema').toEqual([]);

  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations.map((falha) => `${falha.id}: ${falha.nodes.map((no) => no.target.join(' ')).join(' | ')}`), 'acessibilidade').toEqual([]);
}
