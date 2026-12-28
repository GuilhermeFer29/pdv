import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { portaDeTeste } from '../telas/porta';

const PRINCIPAL = '/run/media/dev/pdv/frontend';
const ESTACOES = ['catalogo', 'pecas-de-venda', 'texto-valido', 'estoque', 'clientes', 'entrar', 'venda', 'caixa'].map((nome) => `/run/media/dev/pdv-estacoes/${nome}/frontend`);

describe('porta dos testes de tela', () => {
  it('a mesma pasta usa sempre a mesma porta', () => {
    expect(portaDeTeste(PRINCIPAL)).toBe(portaDeTeste(PRINCIPAL));
  });

  it('a pasta principal e cada estação usam portas diferentes', () => {
    const portas = [PRINCIPAL, ...ESTACOES].map(portaDeTeste);

    expect(new Set(portas).size).toBe(portas.length);
  });

  it('fica entre 5200 e 5899, longe das portas que o projeto já usa', () => {
    const portas = Array.from({ length: 500 }, (_, i) => portaDeTeste(`/tmp/tmp.${i}/frontend`));

    expect(Math.min(...portas)).toBeGreaterThanOrEqual(5200);
    expect(Math.max(...portas)).toBeLessThanOrEqual(5899);
    expect(new Set(portas).size).toBeGreaterThan(250);
  });

  it('o playwright.config.ts usa essa porta, e não uma porta fixa', () => {
    const config = readFileSync('playwright.config.ts', 'utf8');

    expect(config).toContain('portaDeTeste(process.cwd())');
    expect(config).not.toMatch(/(--port |127\.0\.0\.1:)\d/);
  });
});
