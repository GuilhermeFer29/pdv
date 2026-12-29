import type { Pedido } from './api/caixa';
import type { Cliente, Endereco, PedidoDoCliente } from './api/clientes';
import type { DadosDoPedido } from './api/pedidos';
import type { Categoria, Produto, Saldo } from './api/produtos';
import { formatarDinheiro, lerDinheiro } from './formato';

/** One line of the order. It keeps the product as it was when it was touched: the price only changes when the API says that it did. The choices are in the order of the product. */
export type Linha = { id: number; produto: Produto; unidades: number; remocoes: string[]; adicionais: string[]; observacao: string };
/** The order being put together. `nome` is what was written, and a client of the register (`cliente`) takes its place. `taxa` is what was typed for the delivery, and `quando`, the time of the last change. `envio` is what came of sending it: nothing yet, a refusal, no answer or the order that the API registered. `totalCerto` is only there while the API said that a price changed and the new ones did not arrive: the total that it gave or, once the order changes, `null`, because nobody knows it. */
export type Venda = { identificador: string; tipo: Pedido['tipo']; nome: string; mesa: string; cliente: Cliente | null; endereco: Endereco | null; taxa: string; quando: number; linhas: Linha[]; envio: null | 'recusado' | 'sem resposta' | Pedido; totalCerto?: number | null };
/** The order as the API registered it: from then on only the payment is left. */
export const lerRegistrado = ({ envio }: Venda) => (typeof envio === 'object' ? envio : null);
/** The order with something changed. What was sent and is not refused stays as it is: the API would not recognize it, or would register another. What changes after a refusal is another order. `quando` is the time of the change. */
export const alterar = (venda: Venda, parte: Partial<Omit<Venda, 'identificador' | 'envio'>>): Venda =>
  lerRegistrado(venda) || venda.envio === 'sem resposta' ? venda : { ...venda, ...(venda.totalCerto !== undefined && { totalCerto: null }), ...parte, quando: Date.now(), envio: null, identificador: venda.envio ? crypto.randomUUID() : venda.identificador };
export type Catalogo = { categorias: Categoria[]; produtos: Produto[]; saldos: Map<number, Pick<Saldo, 'saldo' | 'situacao'>>; maisVendidos: number[] };

export const TIPOS = { balcao: 'Balcão', retirada: 'Retirada', entrega: 'Entrega' };
/** Who an order is for: the name and the table or, without both, the type. */
export const paraQuem = ({ nome, mesa, tipo }: Pick<Pedido, 'nome' | 'mesa' | 'tipo'>) => [nome, mesa && `Mesa ${mesa}`].filter(Boolean).join(' · ') || TIPOS[tipo];

export const escreverEndereco = ({ logradouro, numero, bairro, complemento, referencia }: Endereco) => [logradouro, numero, bairro, complemento, referencia].filter(Boolean).join(', ');
const [MAIS_LINHAS, MAIS_UNIDADES, MAIOR_TAXA] = [50, 999, 99_999]; // the limits of the API
const UMA_UNIDADE = 1000; // the stock is in thousandths
const SEM_CATEGORIA = { id: 0, nome: 'Sem categoria' };
const lerEscolhas = ({ produto, remocoes, adicionais, observacao }: Linha) => JSON.stringify([produto.id, remocoes, adicionais, observacao.trim()]);
export const juntarIguais = (linhas: readonly Linha[]) => linhas.reduce<Linha[]>((juntas, linha) => {
  const igual = juntas.find((outra) => lerEscolhas(outra) === lerEscolhas(linha));
  return igual ? juntas.map((outra) => (outra === igual ? { ...outra, unidades: outra.unidades + linha.unidades } : outra)) : [...juntas, linha];
}, []);
const proximaLinha = (linhas: readonly Linha[]) => Math.max(0, ...linhas.map(({ id }) => id)) + 1;
export const adicionar = (linhas: readonly Linha[], produto: Produto) => juntarIguais([...linhas, { id: proximaLinha(linhas), produto, unidades: 1, remocoes: [], adicionais: [], observacao: '' }]);

const escolhidos = ({ produto, adicionais }: Linha) => produto.adicionais.filter(({ nome }) => adicionais.includes(nome));
export const valorDaLinha = (linha: Linha) => escolhidos(linha).reduce((soma, { preco_centavos }) => soma + preco_centavos, linha.produto.preco_centavos) * linha.unidades;
export const somar = (linhas: readonly Linha[]) => linhas.reduce((soma, linha) => soma + valorDaLinha(linha), 0);
/** What the delivery costs, in cents: zero when it is free, and `null` while nobody said. */
export const lerTaxa = ({ tipo, taxa }: Venda) => (tipo === 'entrega' ? lerDinheiro(taxa) : null);
/** What the customer has to pay, with the delivery, or `null` while nobody knows it. */
export const calcularTotal = (venda: Venda) => (venda.totalCerto === undefined ? somar(venda.linhas) + (lerTaxa(venda) ?? 0) : venda.totalCerto);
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

/** Puts what was asked before in the order, by the catalog of today: the names, the prices and what can still be chosen. `faltas` says by its name what does not come back. */
export function refazer(antes: readonly Linha[], itens: readonly (DadosDoPedido['itens'][number] & { nome?: string })[], produtos: readonly Produto[], acabou: (produto: Produto) => boolean = () => false) {
  return itens.reduce<{ linhas: Linha[]; faltas: string[] }>(({ linhas, faltas }, { produto_id, nome = 'Um produto', unidades, remocoes, adicionais, observacao }) => {
    const produto = produtos.find(({ id }) => id === produto_id);
    if (!produto || !estaAVenda(produto)) return { linhas, faltas: [...faltas, `${produto?.nome ?? nome} não está mais à venda`] };
    if (acabou(produto)) return { linhas, faltas: [...faltas, `${produto.nome} acabou no estoque`] };
    const [tirar, somados] = [produto.remocoes, produto.adicionais.map((cada) => cada.nome)];
    const perdidas = [...remocoes.filter((cada) => !tirar.includes(cada)), ...adicionais.filter((cada) => !somados.includes(cada))];
    return {
      linhas: juntarIguais([...linhas, { id: proximaLinha(linhas), produto, unidades, remocoes: tirar.filter((cada) => remocoes.includes(cada)), adicionais: somados.filter((cada) => adicionais.includes(cada)), observacao }]),
      faltas: [...faltas, ...perdidas.map((escolha) => `${produto.nome} não tem mais “${escolha}”`)],
    };
  }, { linhas: [...antes], faltas: [] });
}
/** What was in an order of a client, as the sale writes it. */
export const lerItens = ({ itens }: PedidoDoCliente) => itens.map(({ produto_id, nome, unidades, remocoes, adicionais, observacao }) => ({ produto_id, nome, unidades, remocoes, adicionais: adicionais.map((cada) => cada.nome), observacao }));

const semAcento = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** What the screen shows: what has every word of the search, in any category, or what is in the chosen tab. The first one, `null`, has the best sellers. */
export function escolherProdutos(catalogo: Omit<Catalogo, 'saldos'>, busca: string, aba: number | null) {
  const aVenda = catalogo.produtos.filter(estaAVenda);
  if (busca.trim()) return aVenda.filter(({ nome }) => semAcento(busca).trim().split(/\s+/).every((palavra) => semAcento(nome).includes(palavra)));
  return aba === null ? catalogo.maisVendidos.flatMap((id) => aVenda.filter((produto) => produto.id === id)) : aVenda.filter((produto) => abaDe(catalogo, produto) === aba);
}

/** Why the order cannot be received yet, or `null`. */
export function porQueNaoRecebe(venda: Venda): string | null {
  const { tipo, nome, cliente, endereco, linhas, totalCerto } = venda;
  if (totalCerto === null) return 'Um preço mudou, e os preços novos ainda não chegaram. Espere um instante.';
  if (!linhas.length) return 'O pedido está vazio. Toque em um produto para começar.';
  if (linhas.length > MAIS_LINHAS) return `Cabem até ${MAIS_LINHAS} linhas num pedido. Tire alguma e faça outro pedido com ela.`;
  if (linhas.some(({ unidades }) => unidades > MAIS_UNIDADES)) return `Cabem até ${MAIS_UNIDADES} unidades numa linha. Diminua a quantidade.`;
  if (tipo === 'retirada' && !cliente && !nome.trim()) return 'Escreva o nome de quem vem buscar.';
  if (tipo !== 'entrega') return null;
  if (!cliente) return 'Escolha o cliente da entrega.';
  if (!endereco) return 'Escolha o endereço da entrega.';
  const taxa = lerTaxa(venda);
  if (taxa === null) return 'Escreva a taxa de entrega, como 5,00, ou marque Grátis.';
  return taxa > MAIOR_TAXA ? `A maior taxa de entrega é ${formatarDinheiro(MAIOR_TAXA)}.` : null;
}
/** An order that is paid later needs someone to be called: at the counter, a client, a name or a table. */
export const aceitaDepois = ({ tipo, nome, mesa, cliente }: Venda) => tipo !== 'balcao' || Boolean(cliente || nome.trim() || mesa.trim());
/** The client goes by the number: the API writes the name and the phone of the register in the order. */
export const montarPedido = (venda: Venda): DadosDoPedido => ({
  identificador: venda.identificador, tipo: venda.tipo, nome: venda.cliente ? '' : venda.nome, mesa: venda.tipo === 'balcao' ? venda.mesa : null, cliente_id: venda.cliente?.id,
  ...(venda.tipo === 'entrega' && { endereco: venda.endereco!, taxa_de_entrega_centavos: lerTaxa(venda) ?? 0 }), total_centavos: calcularTotal(venda) ?? 0,
  itens: venda.linhas.map(({ produto, unidades, remocoes, adicionais, observacao }) => ({ produto_id: produto.id, unidades, remocoes, adicionais, observacao })),
});

/** What the browser keeps of a sale that was not registered: what goes to the API without the address (`enviado`), the fee as it was typed and what came of sending it. The client is only a number, so nothing of the register of clients stays in the browser. */
export type Interrompida = { taxa: string; quando: number; envio: 'recusado' | 'sem resposta' | null; enviado: Omit<DadosDoPedido, 'endereco'> };
export const interromper = (venda: Venda): Interrompida => {
  const { endereco, ...enviado } = montarPedido(venda);
  return { taxa: venda.taxa, quando: venda.quando, envio: typeof venda.envio === 'string' ? venda.envio : null, enviado };
};
/** The sale as it was left, by the catalog of today. What was sent and had no answer comes back exactly as it went, with the total of then: it is how the API recognizes it. */
export function retomar({ taxa, quando, envio, enviado }: Interrompida, cliente: Cliente | null, produtos: readonly Produto[], acabou: (produto: Produto) => boolean): { venda: Venda; faltas: string[] } {
  const { identificador, tipo, nome, mesa, itens, total_centavos } = enviado;
  const venda = { identificador, tipo, nome, mesa: mesa ?? '', cliente, endereco: null, taxa, quando, envio };
  if (envio !== 'sem resposta') {
    const { linhas, faltas } = refazer([], itens, produtos, acabou);
    return { venda: { ...venda, linhas }, faltas };
  }
  const linhas = itens.flatMap(({ produto_id, ...item }, qual) => produtos.filter(({ id }) => id === produto_id).map((produto) => ({ ...item, id: qual + 1, produto })));
  return { venda: { ...venda, linhas, totalCerto: total_centavos }, faltas: [] };
}
const FOLGA = 120_000; // in milliseconds: the clock of this machine and the one of the API are not the same
/** The delivery that was sent before the interruption, among the last orders of its client, if it entered. The address was not kept, so what tells it is the client, the items, the total and the time: a client who always asks for the same thing has other orders like it, and they are older. */
export const acharEnviado = (pedidos: readonly PedidoDoCliente[], { quando, enviado }: Interrompida) => pedidos.find((pedido) =>
  pedido.tipo === enviado.tipo && pedido.total_centavos === enviado.total_centavos && Date.parse(pedido.criado_em) >= quando - FOLGA
  && JSON.stringify(lerItens(pedido).map(({ nome, ...item }) => item)) === JSON.stringify(enviado.itens.map((item) => ({ ...item, observacao: item.observacao.trim() }))));
