import type { Pedido } from './api/caixa';
import type { DadosDoPedido } from './api/pedidos';
import type { Categoria, Produto, Saldo } from './api/produtos';

/** One line of the order. It keeps the product as it was when it was touched: the price only changes when the API says that it did. The choices are in the order of the product. */
export type Linha = { id: number; produto: Produto; unidades: number; remocoes: string[]; adicionais: string[]; observacao: string };
/** The order being put together. `envio` is what came of sending it: nothing yet, a refusal, no answer or the order that the API registered. `totalCerto` is only there while the API said that a price changed and the new ones did not arrive: the total that it gave or, once the order changes, `null`, because nobody knows it. */
export type Venda = { identificador: string; tipo: 'balcao' | 'retirada'; nome: string; mesa: string; linhas: Linha[]; envio: null | 'recusado' | 'sem resposta' | Pedido; totalCerto?: number | null };
/** The order as the API registered it: from then on only the payment is left. */
export const lerRegistrado = ({ envio }: Venda) => (typeof envio === 'object' ? envio : null);
/** The order with something changed. What was sent and is not refused stays as it is: the API would not recognize it, or would register another. What changes after a refusal is another order. */
export const alterar = (venda: Venda, parte: Partial<Omit<Venda, 'identificador' | 'envio'>>): Venda =>
  lerRegistrado(venda) || venda.envio === 'sem resposta' ? venda : { ...venda, ...(venda.totalCerto !== undefined && { totalCerto: null }), ...parte, envio: null, identificador: venda.envio ? crypto.randomUUID() : venda.identificador };
export type Catalogo = { categorias: Categoria[]; produtos: Produto[]; saldos: Map<number, Pick<Saldo, 'saldo' | 'situacao'>>; maisVendidos: number[] };

export const TIPOS = { balcao: 'Balcão', retirada: 'Retirada', entrega: 'Entrega' };
/** Who an order is for: the name and the table or, without both, the type. */
export const paraQuem = ({ nome, mesa, tipo }: Pick<Pedido, 'nome' | 'mesa' | 'tipo'>) => [nome, mesa && `Mesa ${mesa}`].filter(Boolean).join(' · ') || TIPOS[tipo];

const [MAIS_LINHAS, MAIS_UNIDADES] = [50, 999]; // the limits of the API
const UMA_UNIDADE = 1000; // the stock is in thousandths
const SEM_CATEGORIA = { id: 0, nome: 'Sem categoria' };
const lerEscolhas = ({ produto, remocoes, adicionais, observacao }: Linha) => JSON.stringify([produto.id, remocoes, adicionais, observacao.trim()]);
export const juntarIguais = (linhas: readonly Linha[]) => linhas.reduce<Linha[]>((juntas, linha) => {
  const igual = juntas.find((outra) => lerEscolhas(outra) === lerEscolhas(linha));
  return igual ? juntas.map((outra) => (outra === igual ? { ...outra, unidades: outra.unidades + linha.unidades } : outra)) : [...juntas, linha];
}, []);
export const adicionar = (linhas: readonly Linha[], produto: Produto) => juntarIguais([...linhas, { id: Math.max(0, ...linhas.map(({ id }) => id)) + 1, produto, unidades: 1, remocoes: [], adicionais: [], observacao: '' }]);

const escolhidos = ({ produto, adicionais }: Linha) => produto.adicionais.filter(({ nome }) => adicionais.includes(nome));
export const valorDaLinha = (linha: Linha) => escolhidos(linha).reduce((soma, { preco_centavos }) => soma + preco_centavos, linha.produto.preco_centavos) * linha.unidades;
export const somar = (linhas: readonly Linha[]) => linhas.reduce((soma, linha) => soma + valorDaLinha(linha), 0);
/** What the customer has to pay, or `null` while nobody knows it. */
export const calcularTotal = ({ linhas, totalCerto }: Venda) => (totalCerto === undefined ? somar(linhas) : totalCerto);
/** The product as the catalog has it now. One that left the catalog stays as it was in the order. */
export const verDeHoje = (produto: Produto, produtos: readonly Produto[] = []) => produtos.find(({ id }) => id === produto.id) ?? produto;
/** The new prices, in every line. */
export const trocarPrecos = ({ linhas }: Venda, produtos: readonly Produto[]) => ({ totalCerto: undefined, linhas: linhas.map((linha) => ({ ...linha, produto: verDeHoje(linha.produto, produtos) })) });
export const escreverEscolhas = ({ remocoes, adicionais, observacao }: Linha) => [...remocoes, ...adicionais.map((nome) => `mais ${nome.toLowerCase()}`), observacao.trim()].filter(Boolean).join(', ');

/** What one unit takes from the stock: a product made of others has no shelf of its own. */
const gastoDe = ({ id, tipo, receita }: Produto): { ingrediente_id: number | null; quantidade: number | null }[] => (tipo === 'composto' ? receita : [{ ingrediente_id: id, quantidade: UMA_UNIDADE }]);

/**
 * How many units of a product can still be sold after what is in the order, and its badge. `resta` is `null` when nothing limits it.
 * It is the count of the API, which has the last word: what it already says is running low or sold out stays so, and it has already taken from the stock what a registered order spends.
 */
export function verEstoque(venda: Venda, { categorias, produtos, saldos }: Omit<Catalogo, 'maisVendidos'>) {
  const gasto = new Map<number | null, number>();
  for (const linha of lerRegistrado(venda) ? [] : venda.linhas) {
    if (categorias.find(({ id }) => id === linha.produto.categoria_id)?.controla_estoque === false) continue;
    for (const { ingrediente_id, quantidade } of [...gastoDe(linha.produto), ...escolhidos(linha)]) gasto.set(ingrediente_id, (gasto.get(ingrediente_id) ?? 0) + (quantidade ?? 0) * linha.unidades);
  }
  return (produto: Produto): { resta: number | null; selo: 'ok' | 'low' | 'out' } => {
    if (produto.disponivel === null) return { resta: null, selo: 'ok' };
    const contados = gastoDe(produto).flatMap(({ ingrediente_id, quantidade }) => {
      const saldo = saldos.get(ingrediente_id!);
      return saldo && saldo.situacao !== 'sem_contagem' ? [{ sobra: saldo.saldo - (gasto.get(ingrediente_id) ?? 0), quantidade: quantidade!, minimo: produtos.find(({ id }) => id === ingrediente_id)?.estoque_minimo ?? 0 }] : [];
    });
    const resta = Math.max(0, Math.min(produto.disponivel, ...contados.map(({ sobra, quantidade }) => Math.floor(sobra / quantidade))));
    const acabando = produto.situacao === 'acabando' || contados.some(({ sobra, minimo }) => sobra <= minimo);
    return { resta, selo: resta === 0 ? 'out' : acabando ? 'low' : 'ok' };
  };
}

export const estaAVenda = ({ ativo, vendavel }: Produto) => ativo && vendavel;
const abaDe = ({ categorias }: Pick<Catalogo, 'categorias'>, { categoria_id }: Produto) => (categorias.find(({ id }) => id === categoria_id) ?? SEM_CATEGORIA).id;
/** The categories that have something to sell. */
export const listarAbas = (catalogo: Pick<Catalogo, 'categorias' | 'produtos'>) => [...catalogo.categorias, SEM_CATEGORIA].filter(({ id }) => catalogo.produtos.some((produto) => estaAVenda(produto) && abaDe(catalogo, produto) === id));

const semAcento = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** What the screen shows: what has every word of the search, in any category, or what is in the chosen tab. The first one, `null`, has the best sellers. */
export function escolherProdutos(catalogo: Omit<Catalogo, 'saldos'>, busca: string, aba: number | null) {
  const aVenda = catalogo.produtos.filter(estaAVenda);
  if (busca.trim()) return aVenda.filter(({ nome }) => semAcento(busca).trim().split(/\s+/).every((palavra) => semAcento(nome).includes(palavra)));
  return aba === null ? catalogo.maisVendidos.flatMap((id) => aVenda.filter((produto) => produto.id === id)) : aVenda.filter((produto) => abaDe(catalogo, produto) === aba);
}

/** Why the order cannot be received yet, or `null`. */
export function porQueNaoRecebe({ tipo, nome, linhas, totalCerto }: Venda): string | null {
  if (totalCerto === null) return 'Um preço mudou, e os preços novos ainda não chegaram. Espere um instante.';
  if (!linhas.length) return 'O pedido está vazio. Toque em um produto para começar.';
  if (linhas.length > MAIS_LINHAS) return `Cabem até ${MAIS_LINHAS} linhas num pedido. Tire alguma e faça outro pedido com ela.`;
  if (linhas.some(({ unidades }) => unidades > MAIS_UNIDADES)) return `Cabem até ${MAIS_UNIDADES} unidades numa linha. Diminua a quantidade.`;
  return tipo === 'retirada' && !nome.trim() ? 'Escreva o nome de quem vem buscar.' : null;
}
/** An order that is paid later needs someone to be called: at the counter, a name or a table. */
export const aceitaDepois = ({ tipo, nome, mesa }: Venda) => tipo !== 'balcao' || Boolean(nome.trim() || mesa.trim());
export const montarPedido = (venda: Venda): DadosDoPedido => ({
  identificador: venda.identificador, tipo: venda.tipo, nome: venda.nome, mesa: venda.tipo === 'balcao' ? venda.mesa : null, total_centavos: calcularTotal(venda) ?? 0,
  itens: venda.linhas.map(({ produto, unidades, remocoes, adicionais, observacao }) => ({ produto_id: produto.id, unidades, remocoes, adicionais, observacao })),
});
