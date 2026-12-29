import { api } from './cliente';

export interface Endereco { logradouro: string; numero: string; bairro: string; complemento: string; referencia: string }
/** What is registered about a client, as the API takes it: the phone is only digits. A change replaces everything, with the addresses. */
export interface DadosDoCliente { nome: string; telefone: string; observacao: string; enderecos: Endereco[] }
export interface Cliente extends DadosDoCliente { id: number }
export interface PedidoDoCliente { id: number; dia: string; total_centavos: number; itens: { nome: string; unidades: number }[] }

/** The most that the API answers to one search. */
export const MAIS_NA_BUSCA = 20;
/** Who has this piece of name or of phone, the newest first. An empty search brings the last ones that were registered. */
export const buscarClientes = (busca: string) => api<Cliente[]>(`/clientes?${new URLSearchParams({ busca })}`);
export const salvarCliente = (dados: DadosDoCliente, id: number | null) => (id === null ? api('/clientes', { corpo: dados }) : api(`/clientes/${id}`, { metodo: 'PUT', corpo: dados }));
/** The last five, the newest first. */
export const listarPedidosDoCliente = (id: number) => api<PedidoDoCliente[]>(`/clientes/${id}/pedidos`);
