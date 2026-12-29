import type { Pedido } from './caixa';
import { api } from './cliente';

export interface Endereco { logradouro: string; numero: string; bairro: string; complemento: string; referencia: string }
/** What is registered about a client, as the API takes it: the phone is only digits. A change replaces everything, with the addresses. */
export interface DadosDoCliente { nome: string; telefone: string; observacao: string; enderecos: Endereco[] }
export interface Cliente extends DadosDoCliente { id: number }
export interface PedidoDoCliente extends Pedido { dia: string; telefone: string | null; endereco: Endereco | null; itens: { produto_id: number; nome: string; unidades: number; remocoes: string[]; adicionais: { nome: string }[]; observacao: string }[] }

export const MAIS_NA_BUSCA = 20; // the most that the API answers to one search
/** Who has this piece of name or of phone, the newest first. An empty search brings the last ones that were registered. */
export const buscarClientes = (busca: string) => api<Cliente[]>(`/clientes?${new URLSearchParams({ busca })}`);
export const salvarCliente = (dados: DadosDoCliente, id: number | null) => (id === null ? api<Cliente>('/clientes', { corpo: dados }) : api<Cliente>(`/clientes/${id}`, { metodo: 'PUT', corpo: dados }));
/** The last five, the newest first. */
export const listarPedidosDoCliente = (id: number) => api<PedidoDoCliente[]>(`/clientes/${id}/pedidos`);
/** The client with this number. The API only looks for a piece of name or of phone, so it is looked for among the last ones that were registered, where a new one is, and then by the phone of the last order. If it is in neither, the number is still enough for an order: the API knows the name. */
export async function acharCliente(id: number): Promise<Cliente> {
  const achar = async (busca: string) => (await buscarClientes(busca)).find((cliente) => cliente.id === id);
  const peloPedido = async () => { const telefone = (await listarPedidosDoCliente(id))[0]?.telefone; return telefone ? achar(telefone) : undefined; };
  return (await achar('')) ?? (await peloPedido()) ?? { id, nome: 'Cliente do cadastro', telefone: '', observacao: '', enderecos: [] };
}
