import type { Forma, Parte, Pedido } from './api/caixa';
import { formatarDinheiro } from './formato';

export const FORMAS: Record<Forma, string> = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito' };
export const MAIS_PARTES = 10; // the limit of the API
const NOTAS = [200, 500, 1000, 2000, 5000, 10_000, 20_000];
const REDONDOS = [500, 1000, 5000, 10_000];
const ESTRANHO = 10; // how many times the total the customer hands over before the screen asks

const somar = (valores: readonly number[]) => valores.reduce((soma, valor) => soma + valor, 0);

/** Up to three values above the total that the customer is likely to hand over: the next round ones and the notes that exist. For R$ 51,00: 55, 60 and 100. */
export const sugerirNotas = (total: number): number[] =>
  [...new Set([...REDONDOS.map((passo) => (Math.floor(total / passo) + 1) * passo), ...NOTAS.filter((nota) => nota > total)])].sort((a, b) => a - b).slice(0, 3);

export const calcularFalta = (total: number, partes: readonly Parte[]) => total - somar(partes.map(({ valor_centavos }) => valor_centavos));
/** What the customer handed over, with the change still in it. */
export const calcularEntregue = (partes: readonly Parte[]) => somar(partes.map(({ valor_centavos, recebido_centavos }) => recebido_centavos ?? valor_centavos));
export const pareceErrado = (total: number, partes: readonly Parte[]) => calcularEntregue(partes) > ESTRANHO * total;

/** The notice of an order that was paid. The change that counts is the one of the API. */
export function contarPagamento({ numero, pagamentos }: Pedido): string {
  const troco = somar(pagamentos.map(({ troco_centavos }) => troco_centavos ?? 0));
  return `Pedido ${numero} recebido.${troco ? ` Troco de ${formatarDinheiro(troco)}.` : ''}`;
}
