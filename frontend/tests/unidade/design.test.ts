import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const listar = (pasta: string): string[] =>
  readdirSync(pasta, { withFileTypes: true }).flatMap((item) => (item.isDirectory() ? listar(join(pasta, item.name)) : [join(pasta, item.name)]));

describe('design preso ao DESIGN.md', () => {
  it('tem o tema igual ao que o DESIGN.md gera', () => {
    const gerado = execFileSync('node_modules/.bin/design.md', ['export', '--format', 'css-tailwind', '../DESIGN.md'], { encoding: 'utf8' });

    expect(readFileSync('src/styles/theme.css', 'utf8')).toBe(gerado);
  });

  it('passa no verificador oficial sem erros nem avisos', () => {
    const saida = execFileSync('node_modules/.bin/design.md', ['lint', '../DESIGN.md'], { encoding: 'utf8' });

    expect(JSON.parse(saida).summary).toMatchObject({ errors: 0, warnings: 0 });
  });

  it('não tem cor escrita à mão fora do tema', () => {
    const arquivos = listar('src').filter((arquivo) => /\.(tsx?|css)$/.test(arquivo) && !arquivo.endsWith('theme.css'));
    const soltas = arquivos.flatMap((arquivo) =>
      [...readFileSync(arquivo, 'utf8').matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\((?!23[ _]35[ _]28)/g)].map(([cor]) => `${arquivo}: ${cor}`),
    );

    expect(soltas).toEqual([]);
  });

  it('serve as fontes sem a função que troca "(6)" por um número em círculo', () => {
    // GSUB feature tags are stored as plain 4-letter tags inside the font file.
    const fonte = execFileSync('uvx', ['--quiet', '--from', 'fonttools', '--with', 'brotli', 'ttx', '-q', '-t', 'GSUB', '-o', '-', 'public/fonts/RethinkSans.woff2'], { encoding: 'utf8' });

    expect(fonte).not.toContain('FeatureTag value="liga"');
  });
});
