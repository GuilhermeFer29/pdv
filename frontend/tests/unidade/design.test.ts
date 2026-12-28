import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const TEMA = 'src/styles/theme.css';

const listar = (pasta: string): string[] =>
  readdirSync(pasta, { withFileTypes: true }).flatMap((item) => (item.isDirectory() ? listar(join(pasta, item.name)) : [join(pasta, item.name)]));

// The 148 named colors of CSS.
const COM_NOME = new RegExp(
  '\\b(?:aliceblue|antiquewhite|aqua|aquamarine|azure|beige|bisque|black|blanchedalmond|blue|blueviolet|brown|burlywood|cadetblue|chartreuse|chocolate|coral|cornflowerblue|cornsilk|crimson|cyan|' +
    'darkblue|darkcyan|darkgoldenrod|darkgray|darkgreen|darkgrey|darkkhaki|darkmagenta|darkolivegreen|darkorange|darkorchid|darkred|darksalmon|darkseagreen|darkslateblue|darkslategray|darkslategrey|' +
    'darkturquoise|darkviolet|deeppink|deepskyblue|dimgray|dimgrey|dodgerblue|firebrick|floralwhite|forestgreen|fuchsia|gainsboro|ghostwhite|gold|goldenrod|gray|green|greenyellow|grey|honeydew|hotpink|' +
    'indianred|indigo|ivory|khaki|lavender|lavenderblush|lawngreen|lemonchiffon|lightblue|lightcoral|lightcyan|lightgoldenrodyellow|lightgray|lightgreen|lightgrey|lightpink|lightsalmon|lightseagreen|' +
    'lightskyblue|lightslategray|lightslategrey|lightsteelblue|lightyellow|lime|limegreen|linen|magenta|maroon|mediumaquamarine|mediumblue|mediumorchid|mediumpurple|mediumseagreen|mediumslateblue|' +
    'mediumspringgreen|mediumturquoise|mediumvioletred|midnightblue|mintcream|mistyrose|moccasin|navajowhite|navy|oldlace|olive|olivedrab|orange|orangered|orchid|palegoldenrod|palegreen|paleturquoise|' +
    'palevioletred|papayawhip|peachpuff|peru|pink|plum|powderblue|purple|rebeccapurple|red|rosybrown|royalblue|saddlebrown|salmon|sandybrown|seagreen|seashell|sienna|silver|skyblue|slateblue|slategray|' +
    'slategrey|snow|springgreen|steelblue|tan|teal|thistle|tomato|turquoise|violet|wheat|white|whitesmoke|yellow|yellowgreen)\\b',
  'gi',
);
const CODIGO_DE_COR = /#[0-9a-f]{3,8}\b/gi;
const FUNCAO_DE_COR = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^)]*\)?/gi;

const porExtenso = (cor: string): string => {
  const digitos = cor.slice(1).toLowerCase();
  return `#${digitos.length <= 4 ? [...digitos].map((digito) => digito + digito).join('') : digitos}`;
};

const coresDoTema = (): Set<string> => new Set([...readFileSync(TEMA, 'utf8').matchAll(CODIGO_DE_COR)].map(([cor]) => porExtenso(cor)));

// Allowed in the final CSS: a theme color, with or without transparency, and the fully transparent color Tailwind uses inside.
const permitida = (cor: string, tema: Set<string>): boolean => tema.has(porExtenso(cor).slice(0, 7)) || /^#0{8}$/.test(porExtenso(cor));

// Reads the CSS the site really serves, so a Tailwind class, a shadow or a border side cannot hide a color.
const coresForaDoTema = (css: string, tema: Set<string>): string[] => {
  const limpo = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@supports[^{]*/g, '');
  const codigos = [...limpo.matchAll(CODIGO_DE_COR)].map(([cor]) => cor).filter((cor) => !permitida(cor, tema));
  const funcoes = [...limpo.matchAll(FUNCAO_DE_COR)].map(([cor]) => cor);
  const nomes = [...limpo.matchAll(/[\w-]+\s*:\s*([^;{}]+)[;}]/g)].flatMap(([, valor = '']) => valor.replace(/var\(--[\w-]+/g, '').match(COM_NOME) ?? []);
  return [...codigos, ...funcoes, ...nomes];
};

// In the code a color only comes from a theme class: no color code or function, no colored SVG, no prop called `color`, no `style` (use <progress>).
const CORES_NO_CODIGO = [
  CODIGO_DE_COR,
  FUNCAO_DE_COR,
  /\b(?:fill|stroke|color|stopColor|floodColor|lightingColor)=(?!"(?:none|currentColor)")\S+/g,
  /\bstyle=\S+/g,
];
const coresNoCodigo = (codigo: string): string[] => CORES_NO_CODIGO.flatMap((regra) => [...codigo.matchAll(regra)].map(([achado]) => achado));

const fontes = listar('public/fonts').filter((arquivo) => arquivo.endsWith('.woff2'));

describe('design preso ao DESIGN.md', () => {
  let saida = '';
  let css = '';
  let pagina = '';

  beforeAll(() => {
    saida = mkdtempSync(join(tmpdir(), 'pdv-design-'));
    execFileSync('node_modules/.bin/vite', ['build', '--outDir', saida, '--emptyOutDir', '--minify', 'false', '--logLevel', 'error']);
    css = listar(saida).filter((arquivo) => arquivo.endsWith('.css')).map((arquivo) => readFileSync(arquivo, 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
    pagina = readFileSync(join(saida, 'index.html'), 'utf8');
  }, 60_000);

  afterAll(() => rmSync(saida, { recursive: true, force: true }));

  it('tem o tema igual ao que o DESIGN.md gera', () => {
    const gerado = execFileSync('node_modules/.bin/design.md', ['export', '--format', 'css-tailwind', '../DESIGN.md'], { encoding: 'utf8' });

    expect(readFileSync(TEMA, 'utf8')).toBe(gerado);
  });

  it('passa no verificador oficial sem erros nem avisos', () => {
    const relatorio = execFileSync('node_modules/.bin/design.md', ['lint', '../DESIGN.md'], { encoding: 'utf8' });

    expect(JSON.parse(relatorio).summary).toMatchObject({ errors: 0, warnings: 0 });
  });

  it.each([
    ['código fora do tema', '.a { color: #123456; }'],
    ['função de cor', '.a { background: hsl(140 60% 30%); }'],
    ['cor da paleta do Tailwind, como em border-l-red-500', ':root { --color-red-500: oklch(63.7% .237 25.331); }'],
    ['nome de cor numa borda', '.a { border: 1px solid rebeccapurple; }'],
    ['nome de cor numa sombra', '.a { box-shadow: 0 0 4px red; }'],
    ['nome de cor numa sombra de texto', '.a { text-shadow: 0 0 2px black }'],
  ])('acha no CSS final: %s', (_, trecho) => {
    expect(coresForaDoTema(trecho, coresDoTema())).not.toEqual([]);
  });

  it('aceita no CSS final as cores do tema, com ou sem transparência', () => {
    const doTema = '.a { color: var(--color-kitchen-ready); background: #1E7540; border-color: #1e754080; box-shadow: 0 0 #0000; white-space: nowrap; outline: 3px solid #fff; }';

    expect(coresForaDoTema(doTema, coresDoTema())).toEqual([]);
  });

  it.each([
    ['código de cor', "const cor = '#1e7540';"],
    ['função de cor', "const cor = 'rgb(23 35 28)';"],
    ['desenho com cor fixa', '<path fill="red" />'],
    ['desenho com cor calculada', '<path stroke={cor} />'],
    ['desenho com color', '<svg color="red" stroke="currentColor" />'],
    ['style com cor depois de uma medida', "<p style={{ width: `${p}%`, backgroundColor: 'red' }}>"],
    ['style com atalho', '<p style={{ color }}>'],
  ])('acha no código: %s', (_, trecho) => {
    expect(coresNoCodigo(trecho)).not.toEqual([]);
  });

  it('aceita no código desenho na cor do texto e medida que muda sem style', () => {
    const certo = '<svg fill="none" stroke="currentColor"><path /></svg><progress className="bg-primary" value={saldo} max={minimo} />';

    expect(coresNoCodigo(certo)).toEqual([]);
  });

  it('só serve cores do tema', () => {
    expect(coresForaDoTema(css, coresDoTema())).toEqual([]);
  });

  it('não escreve cor no código nem declara outro tema', () => {
    const problemas = listar('src')
      .filter((arquivo) => arquivo !== TEMA)
      .flatMap((arquivo) => {
        const texto = readFileSync(arquivo, 'utf8');
        const cores = /\.tsx?$/.test(arquivo) ? coresNoCodigo(texto) : [];
        return [...cores, ...(texto.includes('@theme') ? ['@theme'] : [])].map((achado) => `${arquivo}: ${achado}`);
      });

    expect(problemas).toEqual([]);
  });

  it('não guarda arquivo de imagem em src/', () => {
    expect(listar('src').filter((arquivo) => /\.(?:svg|png|jpe?g|gif|webp|avif|ico|bmp)$/i.test(arquivo))).toEqual([]);
  });

  it('não tem desenho nem imagem escritos na página montada', () => {
    expect(pagina).not.toMatch(/<(?:svg|img)\b/i);
  });

  it('só carrega arquivos do próprio site, sem estilo solto na página, e as fontes são as de public/fonts', () => {
    const enderecos = [...css.matchAll(/url\(["']?([^"')]+)/g)].map(([, endereco]) => `public${endereco}`);

    expect(`${pagina}${css}`).not.toMatch(/(?:https?:)?\/\/\w|@import|<style|\bstyle=/);
    expect([...new Set(enderecos)].sort()).toEqual([...fontes].sort());
    expect(fontes).toHaveLength(2);
  });

  it.each(fontes)('serve %s sem a função que troca "(6)" por um número em círculo', (fonte) => {
    // GSUB feature tags are stored as plain 4-letter tags inside the font file.
    const tabela = execFileSync('uvx', ['--quiet', '--from', 'fonttools', '--with', 'brotli', 'ttx', '-q', '-t', 'GSUB', '-o', '-', fonte], { encoding: 'utf8' });

    expect(tabela).not.toContain('FeatureTag value="liga"');
  }, 30_000);
});
