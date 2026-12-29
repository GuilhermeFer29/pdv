import { api } from './cliente';

export interface Categoria { id: number; nome: string; ordem: number; controla_estoque: boolean }
export type Unidade = 'un' | 'kg' | 'g' | 'l' | 'ml';

/** What is registered about a product, as the API takes it. A change replaces everything, so what a screen does not show goes back as it came. */
export interface DadosDoProduto {
  nome: string; categoria_id: number | null; codigo_de_barras: string | null; preco_centavos: number; custo_centavos: number | null;
  unidade: Unidade; tipo: 'unidade' | 'composto'; estoque_minimo: number; vendavel: boolean; ativo: boolean; remocoes: string[];
  receita: { ingrediente_id: number; quantidade: number }[];
  adicionais: { nome: string; preco_centavos: number; ingrediente_id: number | null; quantidade: number | null }[];
  ncm: string | null; cest: string | null; origem: string | null; csosn: string | null; cclasstrib: string | null;
}
export interface Produto extends DadosDoProduto { id: number; controla_estoque: boolean; disponivel: number | null; situacao: 'ok' | 'acabando' | 'esgotado' }
/** How much there is of a product that has a stock of its own, in thousandths. */
export interface Saldo { produto_id: number; nome: string; categoria_id: number | null; unidade: Unidade; saldo: number; estoque_minimo: number; situacao: Produto['situacao'] | 'sem_contagem' }

export const listarCategorias = () => api<Categoria[]>('/categorias');
export const listarProdutos = () => api<Produto[]>('/produtos');
export const listarSaldos = () => api<Saldo[]>('/estoque/saldos');

/** The categories in the order of the store, the products by name and, by the number of the product, how much there is of each one that has a stock of its own. */
export async function listarCatalogo() {
  const [categorias, produtos, saldos] = await Promise.all([listarCategorias(), listarProdutos(), listarSaldos()]);
  return { categorias, produtos, saldos: new Map(saldos.map((saldo) => [saldo.produto_id, saldo])) };
}

/** Without a number the record is new. */
const salvar = <Dados>(lista: string) => (dados: Dados, id: number | null) => (id === null ? api(lista, { corpo: dados }) : api(`${lista}/${id}`, { metodo: 'PUT', corpo: dados }));
export const salvarCategoria = salvar<Omit<Categoria, 'id'>>('/categorias');
export const salvarProduto = salvar<DadosDoProduto>('/produtos');
