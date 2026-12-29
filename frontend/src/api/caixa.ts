import { api, ErroDaApi } from './cliente';

export type Forma = 'dinheiro' | 'pix' | 'debito' | 'credito';
/** `recebido_centavos` is what the customer handed over in cash, and the API works out the change. */
export interface Parte { forma: Forma; valor_centavos: number; recebido_centavos?: number }
export interface Pedido {
  id: number; numero: number; tipo: 'balcao' | 'retirada' | 'entrega'; nome: string; mesa: string | null; total_centavos: number; criado_em: string;
  pagamentos: { forma: Forma; valor_centavos: number; troco_centavos: number | null }[];
}
export interface Caixa { id: number; aberto_em: string; aberto_por: string; fundo_centavos: number }
type PorForma = Record<`${Forma | `devolvido_${Forma}`}_centavos`, number>;
export interface Fechamento extends Caixa, PorForma {
  fechado_em: string; fechado_por: string; contado_centavos: number; esperado_centavos: number; diferenca_centavos: number; sangrias_centavos: number; suprimentos_centavos: number; pedidos_a_receber: number;
}
/** `identificador` is made here: sent again, the API answers with what it already has. */
export interface Movimento { identificador: string; tipo: 'sangria' | 'suprimento'; valor_centavos: number; motivo: string }

/** The open register, or `null`. */
export const verCaixa = () => api<Caixa | null>('/caixa');
/** What the screen shows. Only the owner may ask for the last closings. */
const verTudo = (dono: boolean) => async () => {
  const [caixa, aReceber, fechamentos] = await Promise.all([verCaixa(), api<Pedido[]>('/pedidos/a-receber'), dono ? api<Fechamento[]>('/caixas') : []]);
  return { caixa, aReceber, fechamentos };
};
export const [verComoDono, verComoAtendente] = [verTudo(true), verTudo(false)];

/** Opening is the only call that the API does not recognize when it is repeated. It keeps one register open at most, so whoever finds it open goes on with that one. */
export const abrirCaixa = (fundo_centavos: number) => api<Caixa>('/caixa/abrir', { corpo: { fundo_centavos } }).catch(async (falha) => {
  const aberto = falha instanceof ErroDaApi && falha.status === 409 && (await verCaixa());
  if (aberto) return aberto;
  throw falha;
});
export const moverDinheiro = (movimento: Movimento) => api('/caixa/movimentos', { corpo: movimento });
/** The number of the register goes along: sent again, it does not close the next one. */
export const fecharCaixa = (caixa_id: number, contado_centavos: number) => api<Fechamento>('/caixa/fechar', { corpo: { caixa_id, contado_centavos } });
export const pagarPedido = (id: number, partes: readonly Parte[]) => api<Pedido>(`/pedidos/${id}/pagamento`, { corpo: { partes } });
