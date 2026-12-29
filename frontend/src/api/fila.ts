import { pagarPedido, type Parte, type Pedido } from './caixa';
import { api } from './cliente';
import type { Endereco } from './clientes';

interface Situacao { preparo: 'na_fila' | 'pronto' | 'entregue' | 'cancelado'; pagamento: 'a_receber' | 'pago' }
/** An open order, as the queue shows it. Late is a word of the API, which knows the limit of the store. */
export interface PedidoDaFila extends Omit<Pedido, 'criado_em' | 'pagamentos'>, Situacao { minutos: number; atrasado: boolean }
export interface PedidoInteiro extends Pedido, Situacao {
  telefone: string | null; endereco: Endereco | null; taxa_de_entrega_centavos: number; registrado_por: string;
  itens: { nome: string; unidades: number; total_centavos: number; remocoes: string[]; adicionais: { nome: string; preco_centavos: number }[]; observacao: string }[];
  pagamentos: (Pedido['pagamentos'][number] & { recebido_centavos: number | null })[];
  cancelamento: { motivo: string; lanche_feito: boolean; cancelado_por: string; autorizado_por: string | null; cancelado_em: string } | null;
}
export interface Cancelamento { motivo: string; lanche_feito: boolean; senha_do_dono?: string; email_do_dono?: string }

/** The ready ones, the late ones and then the oldest: the order is the one of the API. */
export const listarFila = () => api<PedidoDaFila[]>('/fila');
/** Every order of a day, the newest first. Without a day it is today, in Brasília. */
export const listarDoDia = (dia: string | null) => api<PedidoInteiro[]>(`/pedidos${dia ? `?dia=${dia}` : ''}`);
export const verPedido = (id: number) => api<PedidoInteiro>(`/pedidos/${id}`);
export const marcarPedido = (id: number, como: 'pronto' | 'entregue') => api<Pick<PedidoInteiro, 'preparo'>>(`/pedidos/${id}/${como}`, { metodo: 'POST' });
export const receberPedido = (id: number, partes: readonly Parte[]) => pagarPedido(id, partes) as Promise<PedidoInteiro>; // the API answers with the whole order
export const corrigirPagamento = (id: number, partes: readonly Parte[]) => api<PedidoInteiro>(`/pedidos/${id}/pagamento`, { metodo: 'PUT', corpo: { partes } });
/** The password of the owner goes only in the body, which no address and no record of access keeps. */
export const cancelarPedido = (id: number, dados: Cancelamento) => api<PedidoInteiro>(`/pedidos/${id}/cancelar`, { corpo: dados });
