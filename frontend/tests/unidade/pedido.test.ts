import { expect, it } from 'vitest';
import type { Forma } from '../../src/api/caixa';
import type { PedidoInteiro } from '../../src/api/fila';
import { dizerDevolucao, foiPagoAssim } from '../../src/pedido';

const parte = (forma: Forma, valor_centavos: number, recebido_centavos: number | null = null) => ({ forma, valor_centavos, recebido_centavos, troco_centavos: recebido_centavos && recebido_centavos - valor_centavos });

it('devolve cada parte na forma em que entrou, sem contar o troco, e nada do que não foi pago', () => {
  expect(dizerDevolucao({ total_centavos: 5100, pagamentos: [parte('debito', 1000), parte('credito', 2100), parte('dinheiro', 2000, 5000)] })).toBe('R$ 51,00: R$ 10,00 no débito, R$ 21,00 no crédito e R$ 20,00 em dinheiro');
  expect(dizerDevolucao({ total_centavos: 5100, pagamentos: [] })).toBe('');
});

it('o mesmo pagamento é o das mesmas partes, em qualquer ordem, com o mesmo recebido', () => {
  const pago = { pagamento: 'pago', pagamentos: [parte('pix', 3100), parte('dinheiro', 2000, 5000)] } as PedidoInteiro;
  const enviadas = [{ forma: 'dinheiro', valor_centavos: 2000, recebido_centavos: 5000 }, { forma: 'pix', valor_centavos: 3100 }] as const;
  expect([foiPagoAssim(pago, enviadas), foiPagoAssim(pago, enviadas.slice(1)), foiPagoAssim(pago, [{ ...enviadas[0], recebido_centavos: 2000 }, enviadas[1]])]).toEqual([true, false, false]);
  expect(foiPagoAssim({ pagamento: 'a_receber', pagamentos: [] as PedidoInteiro['pagamentos'] } as PedidoInteiro, [])).toBe(false);
});
