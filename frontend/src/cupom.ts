import type { PedidoInteiro } from './api/fila';
import { formatarDinheiro, formatarHora, formatarMomento, formatarTelefone } from './formato';
import { FORMAS, somar } from './pagamento';
import { TIPOS } from './pedido';

/** A line of the paper, already broken and aligned with spaces: up to 48 letters or, in double size (`grande`), up to 24. */
export type Linha = { texto: string; grande: boolean };
type Item = PedidoInteiro['itens'][number];
/** What the kitchen may know. The money, the phone and the address are left out, so its receipt cannot even read them. */
type PedidoDaCozinha = Pick<PedidoInteiro, 'numero' | 'tipo' | 'nome' | 'mesa' | 'criado_em' | 'preparo'> & { itens: (Pick<Item, 'nome' | 'unidades' | 'remocoes' | 'observacao'> & { adicionais: { nome: string }[] })[] };

const LARGURA = 48;
const RECUO = '   '; // what changes in an item goes below its name
const TRACO: Linha = { texto: '-'.repeat(LARGURA), grande: false };

/** Breaks a text between words, and cuts only a word that does not fit in a line of its own. An accent may come apart from its letter, and together they are one. */
const quebrar = (texto: string, cabem: number): string[] => texto.normalize('NFC').match(new RegExp(`\\S.{0,${cabem - 1}}(?!\\S)|\\S{${cabem}}`, 'g')) ?? [];
/** A text after its `marca`, such as "2x ", with the other lines below the text itself and the `valor` at the right end of the first. */
function escrever(texto: string, { marca = '', valor = '', grande = false } = {}): Linha[] {
  const largura = grande ? LARGURA / 2 : LARGURA;
  const cabem = largura - marca.length - (valor ? valor.length + 1 : 0);
  return quebrar(texto, cabem).map((parte, i) => ({ grande, texto: i ? ' '.repeat(marca.length) + parte : marca + (valor ? `${parte.padEnd(cabem)} ${valor}` : parte) }));
}
const comValor = (texto: string, centavos: number, marca = '') => escrever(texto, { marca, valor: formatarDinheiro(centavos) });
const centrar = (texto: string): Linha[] => quebrar(texto, LARGURA).map((parte) => ({ grande: false, texto: ' '.repeat((LARGURA - parte.length) / 2) + parte }));
const avisarCancelado = ({ preparo }: Pick<PedidoInteiro, 'preparo'>) => (preparo === 'cancelado' ? escrever('Pedido cancelado', { grande: true }) : []);

/** What the customer takes. The values of the items and of what was added to them make up the total. */
export function escreverCliente(pedido: PedidoInteiro, loja: string): Linha[] {
  const { numero, criado_em, itens, tipo, nome, telefone, endereco, taxa_de_entrega_centavos, total_centavos, pagamentos } = pedido;
  const [entrega, falta] = [tipo === 'entrega', pedido.pagamento === 'a_receber' && pedido.preparo !== 'cancelado'];
  const onde = [nome, telefone && formatarTelefone(telefone), endereco && `${endereco.logradouro}, ${endereco.numero}, ${endereco.bairro}`, endereco?.complemento, endereco?.referencia];
  return [
    ...centrar(loja),
    ...escrever(`Pedido ${numero}`, { valor: formatarMomento(criado_em) }),
    ...avisarCancelado(pedido),
    TRACO,
    ...itens.flatMap(({ nome: produto, unidades, total_centavos: valor, adicionais }) => [
      ...comValor(produto, valor - unidades * somar(adicionais.map(({ preco_centavos }) => preco_centavos)), `${unidades}x `),
      ...adicionais.flatMap((adicional) => comValor(`mais ${adicional.nome}`, unidades * adicional.preco_centavos, RECUO)),
    ]),
    TRACO,
    ...(taxa_de_entrega_centavos ? comValor('Taxa de entrega', taxa_de_entrega_centavos) : []),
    ...comValor('Total', total_centavos),
    ...pagamentos.flatMap(({ forma, valor_centavos, recebido_centavos, troco_centavos }) => [
      ...comValor(FORMAS[forma], valor_centavos),
      ...(troco_centavos ? [...comValor('Recebido', recebido_centavos ?? 0), ...comValor('Troco', troco_centavos)] : []),
    ]),
    ...(falta && !entrega ? comValor('A receber', total_centavos) : []),
    ...(entrega ? [TRACO, ...onde.flatMap((linha) => escrever(linha || ''))] : []),
    ...(falta && entrega ? escrever(`RECEBER ${formatarDinheiro(total_centavos)}`, { grande: true }) : []),
    TRACO,
    ...centrar('Este papel não é documento fiscal'),
  ];
}

/** What the kitchen needs, to be read from afar: each item in double size and, because the paper has no color, what changes in it in capitals. */
export function escreverCozinha(pedido: PedidoDaCozinha): Linha[] {
  const { numero, tipo, nome, mesa, criado_em, itens } = pedido;
  return [
    ...escrever(`Pedido ${numero}`, { grande: true }),
    ...avisarCancelado(pedido),
    ...escrever([TIPOS[tipo], nome, mesa && `Mesa ${mesa}`].filter(Boolean).join(' · '), { valor: formatarHora(Date.parse(criado_em)) }),
    TRACO,
    ...itens.flatMap(({ nome: produto, unidades, remocoes, adicionais, observacao }) => [
      ...escrever(produto, { marca: `${unidades}x `, grande: true }),
      ...[...[...remocoes, ...adicionais.map((adicional) => `mais ${adicional.nome}`)].map((muda) => muda.toUpperCase()), observacao && `“${observacao}”`].flatMap((nota) => escrever(nota, { marca: RECUO, grande: true })),
    ]),
  ];
}
