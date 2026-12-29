import { api } from './cliente';
import { listarCategorias, listarSaldos } from './produtos';

/** One line of the book of the stock. The quantity is in thousandths and has a sign, and in a count it is the difference to what there was. The sale and the cancelled sale are written by the orders. */
export interface Movimento { id: number; tipo: 'entrada' | 'perda' | 'contagem' | 'venda' | 'cancelamento'; quantidade: number; motivo: string; registrado_por: string; criado_em: string }
/** What a person writes in the book, with the names of the API. In a count the quantity is everything there is. */
export type TipoDeLancamento = 'entradas' | 'perdas' | 'contagens';
export interface Lancamento { produto_id: number; quantidade: number; motivo: string }

export const lancarNoEstoque = (tipo: TipoDeLancamento, dados: Lancamento) => api<Movimento>(`/estoque/${tipo}`, { corpo: dados });

/** The categories that control their stock, in the order of the store, and what there is of each product. */
export const listarEstoque = () => Promise.all([listarCategorias(), listarSaldos()]).then(([categorias, saldos]) => ({ categorias: categorias.filter(({ controla_estoque }) => controla_estoque), saldos }));

/** How much there is of one product now, if it is still in the stock, and its last movements, the newest first. */
export const verNoEstoque = (id: number) => Promise.all([listarSaldos(), api<Movimento[]>(`/estoque/movimentos?produto_id=${id}`)]).then(([saldos, movimentos]) => ({ atual: saldos.find(({ produto_id }) => produto_id === id), movimentos }));
