import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const listar = (pasta: string): string[] =>
  readdirSync(pasta, { withFileTypes: true }).flatMap((item) => (item.isDirectory() ? listar(join(pasta, item.name)) : [join(pasta, item.name)]));

const NOMES = 'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|brown|slate|gray|grey|zinc|neutral|stone|black|white';
// Every way of writing a color by hand: hex, color function, Tailwind palette class, named CSS color.
const COR_SOLTA = [
  /#[0-9a-fA-F]{3,8}\b/g,
  /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/g,
  new RegExp(`\\b(?:bg|text|border|outline|ring|fill|stroke|from|via|to|accent|caret|decoration|divide|shadow)-(?:${NOMES})\\b`, 'g'),
  new RegExp(`\\b(?:color|background|border|outline|fill|stroke)[a-z-]*\\s*:[^;\\n]*?\\b(?:${NOMES})\\b`, 'gi'),
];

const coresSoltas = (texto: string): string[] => COR_SOLTA.flatMap((regra) => [...texto.matchAll(regra)].map(([achado]) => achado));

const fontes = listar('public/fonts').filter((arquivo) => arquivo.endsWith('.woff2'));

describe('design preso ao DESIGN.md', () => {
  it('tem o tema igual ao que o DESIGN.md gera', () => {
    const gerado = execFileSync('node_modules/.bin/design.md', ['export', '--format', 'css-tailwind', '../DESIGN.md'], { encoding: 'utf8' });

    expect(readFileSync('src/styles/theme.css', 'utf8')).toBe(gerado);
  });

  it('passa no verificador oficial sem erros nem avisos', () => {
    const saida = execFileSync('node_modules/.bin/design.md', ['lint', '../DESIGN.md'], { encoding: 'utf8' });

    expect(JSON.parse(saida).summary).toMatchObject({ errors: 0, warnings: 0 });
  });

  it.each([
    ['código da cor', 'color: #1e7540;'],
    ['rgb', 'background: rgb(23 35 28 / 0.4);'],
    ['oklch', 'color: oklch(60% 0.2 150);'],
    ['hsl', "style={{ color: 'hsl(140 60% 30%)' }}"],
    ['nome de cor', 'border: 1px solid red;'],
    ['classe da paleta do Tailwind', '<p className="bg-red-500 p-2">'],
    ['classe de texto branco', '<p className="text-white">'],
  ])('reconhece cor escrita à mão: %s', (_, trecho) => {
    expect(coresSoltas(trecho)).not.toEqual([]);
  });

  it('aceita as cores que vêm do tema', () => {
    const doTema = 'outline: 3px solid var(--color-text); border-color: var(--color-kitchen-ready); white-space: nowrap; <p className="bg-primary text-on-primary border-border">';

    expect(coresSoltas(doTema)).toEqual([]);
  });

  it('não tem cor escrita à mão nem tema paralelo fora do theme.css', () => {
    const arquivos = listar('src').filter((arquivo) => /\.(tsx?|css)$/.test(arquivo) && !arquivo.endsWith('theme.css'));
    const problemas = arquivos.flatMap((arquivo) => {
      const texto = readFileSync(arquivo, 'utf8');
      return [...coresSoltas(texto), ...(texto.includes('@theme') ? ['@theme'] : [])].map((achado) => `${arquivo}: ${achado}`);
    });

    expect(problemas).toEqual([]);
  });

  it('só usa as fontes guardadas em public/fonts', () => {
    const usadas = listar('src')
      .filter((arquivo) => arquivo.endsWith('.css'))
      .flatMap((arquivo) => [...readFileSync(arquivo, 'utf8').matchAll(/url\(['"]?([^'")]+)/g)].map(([, endereco]) => `public${endereco}`));

    expect(usadas.sort()).toEqual([...fontes].sort());
    expect(fontes).toHaveLength(2);
  });

  it.each(fontes)('serve %s sem a função que troca "(6)" por um número em círculo', (fonte) => {
    // GSUB feature tags are stored as plain 4-letter tags inside the font file.
    const tabela = execFileSync('uvx', ['--quiet', '--from', 'fonttools', '--with', 'brotli', 'ttx', '-q', '-t', 'GSUB', '-o', '-', fonte], { encoding: 'utf8' });

    expect(tabela).not.toContain('FeatureTag value="liga"');
  }, 30_000);
});
