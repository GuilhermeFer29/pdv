import { api } from './cliente';

export interface ItemDaCozinha { nome: string; unidades: number; remocoes: string[]; adicionais: string[]; observacao: string }
/** What the kitchen needs of an open order. To the owner and the attendant the API also sends the money, the phone and the address: this screen has no use for them. */
export interface PedidoDaCozinha {
  id: number; numero: number; tipo: 'balcao' | 'retirada' | 'entrega'; nome: string; mesa: string | null; preparo: 'na_fila' | 'pronto'; minutos: number; atrasado: boolean; itens: ItemDaCozinha[];
}

export const verFila = () => api<PedidoDaCozinha[]>('/fila');
/** Both answer the same when they are repeated, and change nothing the second time. */
export const marcarPronto = (id: number) => api(`/pedidos/${id}/pronto`, { metodo: 'POST' });
export const desfazerPronto = (id: number) => api(`/pedidos/${id}/desfazer-pronto`, { metodo: 'POST' });
