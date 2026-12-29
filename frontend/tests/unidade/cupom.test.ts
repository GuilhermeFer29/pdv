import { expect, it } from 'vitest';
import type { PedidoInteiro } from '../../src/api/fila';
import { escreverCliente, escreverCozinha, type Linha } from '../../src/cupom';

const TRACO = '-'.repeat(48);
const FIM = [TRACO, '       Este papel não é documento fiscal'];
const item = (nome: string, unidades: number, total_centavos: number, mais = {}): PedidoInteiro['itens'][number] => ({ nome, unidades, total_centavos, remocoes: [], adicionais: [], observacao: '', ...mais });
const X_BACON = item('X-bacon', 2, 5400, { remocoes: ['sem cebola', 'sem tomate'], adicionais: [{ nome: 'Bacon extra', preco_centavos: 500 }], observacao: 'bem passado' });
const pago = (forma: string, valor_centavos: number, recebido_centavos: number | null = null) => ({ forma, valor_centavos, recebido_centavos, troco_centavos: recebido_centavos && recebido_centavos - valor_centavos });
const pedido = (mais = {}) => ({
  id: 420, numero: 42, tipo: 'balcao', nome: '', mesa: null, telefone: null, endereco: null, preparo: 'na_fila', pagamento: 'pago', taxa_de_entrega_centavos: 0, total_centavos: 5400,
  criado_em: '2026-12-29T01:05:00Z', registrado_por: 'Ana Souza', itens: [X_BACON], pagamentos: [pago('pix', 5400)], cancelamento: null, ...mais,
}) as PedidoInteiro;
const ENTREGA = {
  tipo: 'entrega', nome: 'Maria Lima', telefone: '43999990000', endereco: { logradouro: 'Rua das Flores', numero: '10', bairro: 'Centro', complemento: 'Apto 31', referencia: 'Portão azul' },
  taxa_de_entrega_centavos: 600, total_centavos: 6000, pagamento: 'a_receber', pagamentos: [],
};
/** The lines as they are read, with "#" before the ones in double size. None is wider than the paper. */
const ler = (linhas: Linha[]) => linhas.map(({ texto, grande }) => {
  expect(texto.length, texto).toBeLessThanOrEqual(grande ? 24 : 48);
  return (grande ? '#' : '') + texto;
});
const cliente = (mais = {}, loja = 'Lanchonete da Praça') => ler(escreverCliente(pedido(mais), loja));
/** Only what comes between the items and the end. */
const conta = (mais: object) => cliente({ itens: [], ...mais }).slice(4, -FIM.length);

it('a via do cliente tem a loja, o número, a data e a hora, os itens com adicionais e valores que somam o total, a taxa, a entrega e o que falta receber', () => {
  expect(cliente(ENTREGA)).toEqual([
    '              Lanchonete da Praça',
    'Pedido 42                       28/12/2026 22:05',
    TRACO,
    '2x X-bacon                              R$ 44,00',
    '   mais Bacon extra                     R$ 10,00',
    TRACO,
    'Taxa de entrega                          R$ 6,00',
    'Total                                   R$ 60,00',
    TRACO,
    'Maria Lima',
    '(43) 99999-0000',
    'Rua das Flores, 10, Centro',
    'Apto 31',
    'Portão azul',
    '#RECEBER R$ 60,00',
    ...FIM,
  ]);
});

it('a via da cozinha tem o número e os itens em tamanho dobrado, e em maiúsculas o que tirar e o que acrescentar', () => {
  expect(ler(escreverCozinha(pedido({ mesa: '4', nome: 'João', itens: [X_BACON, item('Refrigerante lata', 12, 8400)] })))).toEqual([
    '#Pedido 42',
    'Balcão · João · Mesa 4                     22:05',
    TRACO,
    '#2x X-bacon',
    '#   SEM CEBOLA',
    '#   SEM TOMATE',
    '#   MAIS BACON EXTRA',
    '#   “bem passado”',
    '#12x Refrigerante lata',
  ]);
});

it('a via da cozinha nem lê preço, telefone, endereço ou pagamento', () => {
  const vigiar = (dado: object): object => new Proxy(dado, {
    get: (alvo, campo) => {
      if (/centavos|telefone|endereco|pagamento/.test(String(campo))) throw new Error(`leu ${String(campo)}`);
      const valor = Reflect.get(alvo, campo);
      return typeof valor === 'object' && valor !== null ? vigiar(valor) : valor;
    },
  });
  const entrega = vigiar(pedido(ENTREGA)) as PedidoInteiro;
  expect(() => escreverCliente(entrega, 'Loja')).toThrow('leu');
  expect(ler(escreverCozinha(entrega))).toContain('Entrega · Maria Lima                       22:05');
});

it('o nome comprido quebra entre palavras, embaixo do nome, com o valor na primeira linha; só a palavra maior que a linha é cortada', () => {
  const comprido = item('Hambúrguer artesanal de costela com queijo coalho e geleia de pimenta', 10, 123_450, { adicionais: [{ nome: 'Maionese temperada da casa com alho assado', preco_centavos: 0 }] });
  expect(cliente({ itens: [comprido, item('A'.repeat(50), 1, 100)] }).slice(3, 9)).toEqual([
    '10x Hambúrguer artesanal de costela  R$ 1.234,50',
    '    com queijo coalho e geleia de',
    '    pimenta',
    '   mais Maionese temperada da casa com   R$ 0,00',
    '   alho assado',
    `1x ${'A'.repeat(37)} R$ 1,00`,
  ]);
  expect(ler(escreverCozinha(pedido({ itens: [comprido] }))).slice(3)).toEqual(['#10x Hambúrguer artesanal', '#    de costela com', '#    queijo coalho e', '#    geleia de pimenta', '#   MAIS MAIONESE', '#   TEMPERADA DA CASA COM', '#   ALHO ASSADO']);
  expect(cliente({}, 'Lanchonete e Pizzaria Nossa Senhora Aparecida do Jardim das Flores').slice(0, 2)).toEqual(['Lanchonete e Pizzaria Nossa Senhora Aparecida do', '               Jardim das Flores']);
});

it('a letra com acento conta como uma, também quando o acento vem separado dela', () => {
  const linhas = cliente({ itens: [item('Pão de açúcar'.normalize('NFD'), 1, 700), item('Pao de acucar', 1, 700)] });
  expect(linhas.slice(3, 5)).toEqual(['1x Pão de açúcar                         R$ 7,00', '1x Pao de acucar                         R$ 7,00']);
});

it('o pagamento mostra cada forma e o troco; sem pagar, o que falta; e só a entrega traz de quem é e "RECEBER" bem grande', () => {
  const TOTAL = 'Total                                   R$ 54,00';
  expect(conta({ pagamentos: [pago('pix', 3400), pago('dinheiro', 2000, 5000)] })).toEqual([
    TOTAL,
    'Pix                                     R$ 34,00',
    'Dinheiro                                R$ 20,00',
    'Recebido                                R$ 50,00',
    'Troco                                   R$ 30,00',
  ]);
  expect(conta({ pagamentos: [pago('dinheiro', 5400, 5400)] })).toEqual([TOTAL, 'Dinheiro                                R$ 54,00']);
  expect(conta({ tipo: 'retirada', nome: 'Caio', telefone: '43999990000', pagamento: 'a_receber', pagamentos: [] })).toEqual([TOTAL, 'A receber                               R$ 54,00']);
  const endereco = { ...ENTREGA.endereco, complemento: '', referencia: '' };
  expect(conta({ ...ENTREGA, endereco, telefone: null, taxa_de_entrega_centavos: 0, pagamento: 'pago', pagamentos: [pago('credito', 6000)] })).toEqual([
    'Total                                   R$ 60,00', 'Crédito                                 R$ 60,00', TRACO, 'Maria Lima', 'Rua das Flores, 10, Centro',
  ]);
});

it('as duas vias de um pedido cancelado dizem isso, e nenhuma manda receber', () => {
  const cancelado = pedido({ ...ENTREGA, preparo: 'cancelado' });
  for (const linhas of [ler(escreverCliente(cancelado, 'Loja')), ler(escreverCozinha(cancelado))]) {
    expect(linhas).toContain('#Pedido cancelado');
    expect(linhas.join()).not.toMatch(/receber/i);
  }
});
