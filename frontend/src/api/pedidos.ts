import type { Pedido } from './caixa';
import { api } from './cliente';

/** What goes to the API about an order. The `identificador` is how it knows an order that is sent again, and `total_centavos` is what the customer was told. */
export interface DadosDoPedido {
  identificador: string; tipo: Pedido['tipo']; nome: string; mesa: string | null; total_centavos: number;
  itens: { produto_id: number; unidades: number; remocoes: string[]; adicionais: string[]; observacao: string }[];
}
export interface PedidoNaFila extends Pick<Pedido, 'id' | 'numero' | 'tipo' | 'nome' | 'mesa'> { preparo: 'na_fila' | 'pronto'; minutos: number; atrasado: boolean }

/** Sent again, it answers with the order as it is now, and registers nothing. The refusal of a total that is not right brings the right one (`total_centavos`). */
export const registrarPedido = (dados: DadosDoPedido) => api<Pedido>('/pedidos', { corpo: dados });
/** The open orders: the ready ones, the late ones and then the oldest. */
export const listarFila = () => api<PedidoNaFila[]>('/fila');
/** The numbers of the products that sold the most in the last 30 days. */
export const listarMaisVendidos = () => api<number[]>('/produtos/mais-vendidos');
