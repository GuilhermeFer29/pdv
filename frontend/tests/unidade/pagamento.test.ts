import { describe, expect, it } from 'vitest';
import type { Pedido } from '../../src/api/caixa';
import { formatarEspera, formatarMomento } from '../../src/formato';
import { calcularEntregue, calcularFalta, contarPagamento, pareceErrado, sugerirNotas } from '../../src/pagamento';

const dinheiro = (valor_centavos: number, recebido_centavos?: number) => ({ forma: 'dinheiro' as const, valor_centavos, recebido_centavos });

describe('pagamento em centavos', () => {
  it.each([[5100, [5500, 6000, 10_000]], [5000, [5500, 6000, 10_000]], [2350, [2500, 3000, 5000]], [800, [1000, 2000, 5000]], [150, [200, 500, 1000]], [19_990, [20_000]], [25_001, [25_500, 26_000, 30_000]]])('para %i sugere as notas %j', (total, notas) => {
    expect(sugerirNotas(total)).toEqual(notas);
  });

  it('soma as partes, e o troco não conta como pago', () => {
    const partes = [dinheiro(2000, 5000), dinheiro(1000)];
    expect([calcularFalta(5100, partes), calcularEntregue(partes)]).toEqual([2100, 6000]);
  });

  it('só estranha o que passa de 10 vezes o total', () => {
    expect([51_000, 51_001].map((recebido) => pareceErrado(5100, [dinheiro(5100, recebido)]))).toEqual([false, true]);
    expect(pareceErrado(0, [])).toBe(false);
  });

  it('o aviso soma o troco de cada parte que a API devolve', () => {
    const pago = (...trocos: (number | null)[]) => ({ numero: 48, pagamentos: trocos.map((troco_centavos) => ({ ...dinheiro(100), troco_centavos })) }) as unknown as Pedido;
    expect([contarPagamento(pago(900, 100, null)), contarPagamento(pago(0))]).toEqual(['Pedido 48 recebido. Troco de R$ 10,00.', 'Pedido 48 recebido.']);
  });
});

describe('tempo', () => {
  it('mostra o instante no horário de Brasília', () => {
    expect(formatarMomento('2026-12-29T01:05:00Z')).toBe('28/12/2026 às 22:05');
  });

  it.each([[-3, '0 min'], [0.9, '0 min'], [59, '59 min'], [60, '1 h 0 min'], [125, '2 h 5 min'], [1440, '1 dia'], [4400, '3 dias']])('há %d minutos é "%s"', (minutos, texto) => {
    expect(formatarEspera('2026-12-28T12:00:00Z', Date.parse('2026-12-28T12:00:00Z') + minutos * 60_000)).toBe(texto);
  });
});
