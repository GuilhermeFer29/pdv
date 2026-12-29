import { api, ErroDaApi, lerSessao } from './cliente';

export type Forma = 'dinheiro' | 'pix' | 'debito' | 'credito';
/** `recebido_centavos` is what the customer handed over in cash, and the API works out the change. */
export interface Parte { forma: Forma; valor_centavos: number; recebido_centavos?: number }
export interface Pedido {
  id: number; numero: number; tipo: 'balcao' | 'retirada' | 'entrega'; nome: string; mesa: string | null; total_centavos: number; criado_em: string;
  pagamentos: { forma: Forma; valor_centavos: number; troco_centavos: number | null }[];
}
export interface Caixa { id: number; aberto_em: string; aberto_por: string; fundo_centavos: number }
export interface Fechamento extends Caixa, Record<`${Forma | `devolvido_${Forma}`}_centavos`, number> {
  fechado_em: string; fechado_por: string; contado_centavos: number; esperado_centavos: number; diferenca_centavos: number; sangrias_centavos: number; suprimentos_centavos: number; pedidos_a_receber: number;
}
/** `quando` is the time of the first send, of one that is waiting for an answer. */
export interface Movimento { identificador: string; tipo: 'sangria' | 'suprimento'; valor_centavos: number; motivo: string; quando?: number }

export const verCaixa = () => api<Caixa | null>('/caixa'); // `null` when none is open
/** What the screen shows. Only the owner may ask for the last closings. */
const verTudo = (dono: boolean) => () =>
  Promise.all([verCaixa(), api<Pedido[]>('/pedidos/a-receber'), dono ? api<Fechamento[]>('/caixas') : []]).then(([caixa, aReceber, fechamentos]) => ({ caixa, aReceber, fechamentos }));
export const [verComoDono, verComoAtendente] = [verTudo(true), verTudo(false)];

/** Opening is the only call that the API does not recognize when it is repeated. It keeps one register open at most, so whoever finds it open goes on with that one. */
export const abrirCaixa = (fundo_centavos: number) => api<Caixa>('/caixa/abrir', { corpo: { fundo_centavos } }).catch(async (falha) => {
  const aberto = falha instanceof ErroDaApi && falha.status === 409 && (await verCaixa());
  return aberto || Promise.reject(falha);
});

const PENDENTE = 'pdv-pendente';
const chaveDoPendente = (tipo: Movimento['tipo']) => { const { loja, nome } = lerSessao() ?? {}; return PENDENTE + JSON.stringify([loja, nome, tipo]); };
/** What this person sent and has no answer yet: no screen shows what entered, so it outlives the screen and a reload, until whoever is in leaves the system. */
export const lerPendente = (tipo: Movimento['tipo']): Movimento | null => JSON.parse(sessionStorage.getItem(chaveDoPendente(tipo)) ?? 'null');
export const esquecerPendentes = () => Object.keys(sessionStorage).filter((chave) => chave.startsWith(PENDENTE)).forEach((chave) => sessionStorage.removeItem(chave));
/** The API answers a repeated `identificador` with what it already has. Refused after it was looked at (409 and 422), the movement never entered. With any other refusal, such as an ended session, nobody knows. */
export const moverDinheiro = ({ quando, ...movimento }: Movimento) => {
  const chave = chaveDoPendente(movimento.tipo);
  sessionStorage.setItem(chave, JSON.stringify({ ...movimento, quando: quando ?? lerPendente(movimento.tipo)?.quando ?? Date.now() }));
  return api('/caixa/movimentos', { corpo: movimento }).then(() => sessionStorage.removeItem(chave), (falha) => { if ([409, 422].includes(falha.status)) sessionStorage.removeItem(chave); throw falha; });
};
/** The number of the register goes along: sent again, it does not close the next one. */
export const fecharCaixa = (caixa_id: number, contado_centavos: number) => api<Fechamento>('/caixa/fechar', { corpo: { caixa_id, contado_centavos } });
export const pagarPedido = (id: number, partes: readonly Parte[]) => api<Pedido>(`/pedidos/${id}/pagamento`, { corpo: { partes } });
