import type { Forma, Parte } from './api/caixa';
import type { PedidoInteiro } from './api/fila';
import { formatarDinheiro } from './formato';

export const TIPOS = { balcao: 'Balcão', retirada: 'Retirada', entrega: 'Entrega' };
const SITUACOES = { na_fila: 'em preparo', pronto: 'pronto', entregue: 'entregue', cancelado: 'cancelado' };
const NA_FORMA: Record<Forma, string> = { dinheiro: 'em dinheiro', pix: 'em Pix', debito: 'no débito', credito: 'no crédito' };
type Item = PedidoInteiro['itens'][number];

/** For whom the order is: the name, the table or both. */
export const dizerPara = ({ nome, mesa }: Pick<PedidoInteiro, 'nome' | 'mesa'>) => [nome, mesa && `Mesa ${mesa}`].filter(Boolean).join(' · ') || 'Sem nome';
/** What to leave out, which the registration of the product already writes with "sem", what to add and what was written by hand. */
export const dizerComo = ({ remocoes, adicionais, observacao }: Pick<Item, 'remocoes' | 'adicionais' | 'observacao'>) => [...remocoes, ...adicionais.map(({ nome }) => `mais ${nome}`), observacao].filter(Boolean).join(' · ');
/** How the order is now, to go after "está": "em preparo e a receber". */
export const dizerSituacao = ({ preparo, pagamento }: Pick<PedidoInteiro, 'preparo' | 'pagamento'>) => `${SITUACOES[preparo]}${preparo === 'cancelado' ? '' : pagamento === 'pago' ? ' e pago' : ' e a receber'}`;

/** What goes back to the customer, each part in the form it came: "R$ 51,00: R$ 31,00 em Pix e R$ 20,00 em dinheiro". Empty when nothing was received. */
export function dizerDevolucao({ total_centavos, pagamentos }: Pick<PedidoInteiro, 'total_centavos' | 'pagamentos'>): string {
  const partes = pagamentos.map(({ forma, valor_centavos }) => `${formatarDinheiro(valor_centavos)} ${NA_FORMA[forma]}`);
  return partes.length > 1 ? `${formatarDinheiro(total_centavos)}: ${new Intl.ListFormat('pt-BR').format(partes)}` : partes.join();
}

/** The notice of an order that was cancelled, with what the API has: someone else may have cancelled it first, and in another way. */
export function contarCancelamento(pedido: PedidoInteiro): string {
  const devolucao = dizerDevolucao(pedido);
  return `Pedido ${pedido.numero} cancelado. O que ele tirou do estoque ${pedido.cancelamento?.lanche_feito ? 'ficou como perda' : 'voltou'}. ${devolucao ? `Devolva ao cliente ${devolucao}.` : 'Não há dinheiro a devolver.'}`;
}

const resumir = (partes: readonly (Omit<Parte, 'recebido_centavos'> & { recebido_centavos?: number | null })[]) => partes.map(({ forma, valor_centavos, recebido_centavos }) => `${forma} ${valor_centavos} ${recebido_centavos ?? ''}`).sort().join();
/** The same parts in another order are the same payment, as in the API. */
export const foiPagoAssim = ({ pagamento, pagamentos }: PedidoInteiro, partes: readonly Parte[]) => pagamento === 'pago' && resumir(pagamentos) === resumir(partes);
