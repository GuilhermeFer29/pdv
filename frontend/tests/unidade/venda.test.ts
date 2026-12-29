import { expect, it } from 'vitest';
import type { PedidoDoCliente } from '../../src/api/clientes';
import type { Produto } from '../../src/api/produtos';
import { acharEnviado, aceitaDepois, adicionar, alterar, calcularTotal, escreverEscolhas, interromper, juntarIguais, montarPedido, paraQuem, porQueNaoRecebe, refazer, retomar, somar, trocarPrecos, valorDaLinha, verEstoque, type Linha, type Venda } from '../../src/venda';

const produto = (id: number, nome: string, categoria_id: number | null, mais: object = {}) => ({ id, nome, categoria_id, preco_centavos: 1000, tipo: 'unidade', estoque_minimo: 0, disponivel: null, situacao: 'ok', vendavel: true, ativo: true, receita: [], remocoes: [], adicionais: [], ...mais }) as unknown as Produto;
const LATA = produto(7, 'Refrigerante lata', 2, { preco_centavos: 700, disponivel: 5, estoque_minimo: 2000 });
const LANCHE = produto(3, 'Pão de açaí', 1, { preco_centavos: 2200, tipo: 'composto', receita: [{ ingrediente_id: 41, quantidade: 50 }], adicionais: [{ nome: 'Bacon extra', preco_centavos: 500, ingrediente_id: 41, quantidade: 50 }] });
const COMBO = { ...LANCHE, id: 4, nome: 'Combo', categoria_id: 2, disponivel: 4 }; // the same recipe, in a category that controls the stock
const linha = (de: Produto, unidades = 1, mais: Partial<Linha> = {}): Linha => ({ id: 1, produto: de, unidades, remocoes: [], adicionais: [], observacao: '', ...mais });
const venda = (mais: Partial<Venda>): Venda => ({ identificador: 'a', tipo: 'balcao', nome: '', mesa: '', cliente: null, endereco: null, taxa: '', quando: 0, linhas: [linha(LATA)], envio: null, ...mais });
const CASA = { logradouro: 'Rua das Flores', numero: '120', bairro: 'Centro', complemento: '', referencia: '' };
const MARIA = { id: 31, nome: 'Maria da Silva', telefone: '43999990000', observacao: '', enderecos: [CASA] };
const entrega = (mais: Partial<Venda> = {}) => venda({ tipo: 'entrega', cliente: MARIA, endereco: CASA, taxa: '8', ...mais });
const REGISTRADO = { numero: 48 } as Venda['envio'];
const ESCOLHAS = { remocoes: ['sem cebola'], adicionais: ['Bacon extra'], observacao: 'bem passado' };
const catalogo = {
  categorias: [{ id: 1, nome: 'Lanches', ordem: 1, controla_estoque: false }, { id: 2, nome: 'Bebidas', ordem: 2, controla_estoque: true }],
  produtos: [LATA, LANCHE, COMBO, produto(41, 'Bacon', 2, { vendavel: false, estoque_minimo: 100 })],
  saldos: new Map(([[7, 5000, 'ok'], [41, 200, 'ok']] as const).map(([produto_id, saldo, situacao]) => [produto_id as number, { produto_id, saldo, situacao }])),
};

it('soma o mesmo produto com as mesmas escolhas, e o que é diferente fica em outra linha', () => {
  const linhas = [LANCHE, LANCHE, LATA].reduce(adicionar, [linha(LANCHE, 1, { remocoes: ['sem cebola'] })]);
  expect(linhas.map(({ id, produto: { nome }, unidades, remocoes }) => [id, nome, unidades, remocoes.length])).toEqual([[1, 'Pão de açaí', 1, 1], [2, 'Pão de açaí', 2, 0], [3, 'Refrigerante lata', 1, 0]]);
  expect(juntarIguais(linhas.map((cada) => ({ ...cada, remocoes: [], observacao: cada.id === 1 ? ' ' : '' }))).map(({ id, unidades }) => [id, unidades])).toEqual([[1, 3], [3, 1]]);
  for (const outra of [{ adicionais: ['Bacon extra'] }, { observacao: 'bem passado' }]) expect(juntarIguais([linha(LANCHE), linha(LANCHE, 1, outra)])).toHaveLength(2);
});

it('a linha vale o produto e os adicionais, vezes as unidades, e vai para a API com o total que a tela mostrou e a mesa só no balcão', () => {
  const cheia = linha(LANCHE, 3, ESCOLHAS);
  expect([valorDaLinha(cheia), somar([cheia, linha(LATA, 2)]), somar([])]).toEqual([8100, 9500, 0]);
  expect([escreverEscolhas(cheia), escreverEscolhas(linha(LATA))]).toEqual(['sem cebola, mais bacon extra, bem passado', '']);
  const pedido = venda({ nome: 'Rosa', mesa: '4', linhas: [cheia] });
  expect(montarPedido(pedido)).toEqual({ identificador: 'a', tipo: 'balcao', nome: 'Rosa', mesa: '4', total_centavos: 8100, itens: [{ produto_id: 3, unidades: 3, ...ESCOLHAS }] });
  expect(montarPedido({ ...pedido, tipo: 'retirada' })).toMatchObject({ tipo: 'retirada', mesa: null });
});

it.each([
  ['nada', [], LATA, 5, 'ok'], ['2 latas', [linha(LATA, 2)], LATA, 3, 'ok'], ['3 latas', [linha(LATA, 3)], LATA, 2, 'low'], ['5 latas', [linha(LATA, 5)], LATA, 0, 'out'], ['6 latas', [linha(LATA, 6)], LATA, 0, 'out'],
  ['um combo, que gasta a receita', [linha(COMBO)], COMBO, 3, 'ok'], ['um combo com adicional', [linha(COMBO, 1, ESCOLHAS)], COMBO, 2, 'low'], ['lanches que não controlam estoque', [linha(LANCHE, 90)], COMBO, 4, 'ok'], ['combos demais', [linha(COMBO, 9)], LANCHE, null, 'ok'],
  ['nada, e a API diz que está acabando', [], { ...LATA, situacao: 'acabando' as const }, 5, 'low'], ['nada, e a API diz que acabou', [], { ...LATA, disponivel: 0 }, 0, 'out'],
] as const)('com %s no pedido, o que resta e o selo contam o que ele gasta', (_, linhas, qual, resta, selo) => {
  expect(verEstoque(venda({ linhas: [...linhas] }), catalogo)(qual)).toEqual({ resta, selo });
  expect(verEstoque(venda({ linhas: [...linhas], envio: REGISTRADO }), catalogo)(qual), 'a API já tirou do estoque o que foi registrado').toEqual(verEstoque(venda({ linhas: [] }), catalogo)(qual));
});

it('o que foi enviado não muda, e o que muda depois de uma recusa é outro pedido', () => {
  for (const envio of ['sem resposta', REGISTRADO] as const) expect(alterar(venda({ envio }), { nome: 'Rosa' })).toEqual(venda({ envio }));
  expect([alterar(venda({}), { nome: 'Rosa' }), alterar(venda({ envio: 'recusado' }), { nome: 'Rosa' })].map(({ nome, envio, identificador }) => [nome, envio, identificador === 'a'])).toEqual([['Rosa', null, true], ['Rosa', null, false]]);
});

it('com os preços velhos, o total é o que a API disse, até o pedido mudar: aí ninguém sabe, e não dá para receber até os novos chegarem', () => {
  const recusada = venda({ totalCerto: 900 });
  expect([calcularTotal(recusada), montarPedido(recusada).total_centavos, porQueNaoRecebe(recusada)]).toEqual([900, 900, null]);
  const mudada = alterar(recusada, { linhas: [linha(LATA, 2)] });
  expect([calcularTotal(mudada), porQueNaoRecebe(mudada)]).toEqual([null, 'Um preço mudou, e os preços novos ainda não chegaram. Espere um instante.']);
  expect(calcularTotal(alterar(mudada, trocarPrecos(mudada, [{ ...LATA, preco_centavos: 900 }])))).toBe(1800);
});

it('a entrega soma a taxa escrita e leva o cliente, pelo número, e o endereço; nos outros tipos, nem taxa nem endereço vão', () => {
  expect(montarPedido(entrega({ nome: 'Rosa', mesa: '4' }))).toEqual({
    identificador: 'a', tipo: 'entrega', nome: '', mesa: null, cliente_id: 31, endereco: CASA, taxa_de_entrega_centavos: 800, total_centavos: 1500, itens: [{ produto_id: 7, unidades: 1, remocoes: [], adicionais: [], observacao: '' }],
  });
  expect(montarPedido(entrega({ tipo: 'retirada' }))).toEqual({ identificador: 'a', tipo: 'retirada', nome: '', mesa: null, cliente_id: 31, total_centavos: 700, itens: [expect.anything()] });
  expect(['', 'abc', '0', '0,00', '5,5', 'R$ 1.000,00'].map((taxa) => calcularTotal(entrega({ taxa })))).toEqual([700, 700, 700, 700, 1250, 100_700]);
});

it('na entrega diz o que falta, na ordem em que se resolve: o cliente, o endereço e a taxa', () => {
  const TAXA = 'Escreva a taxa de entrega, como 5,00, ou marque Grátis.';
  expect([entrega({ linhas: [], cliente: null }), entrega({ cliente: null, endereco: null, taxa: '' }), entrega({ endereco: null, taxa: '' }), ...['', 'abc', '1.000', '999,99', '0'].map((taxa) => entrega({ taxa }))].map(porQueNaoRecebe)).toEqual([
    'O pedido está vazio. Toque em um produto para começar.', 'Escolha o cliente da entrega.', 'Escolha o endereço da entrega.', TAXA, TAXA, 'A maior taxa de entrega é R$ 999,99.', null, null,
  ]);
  expect([venda({ tipo: 'retirada', cliente: MARIA }), venda({ cliente: MARIA })].map((cada) => [porQueNaoRecebe(cada), aceitaDepois(cada)])).toEqual([[null, true], [null, true]]);
});

it('refaz um pedido pelo cadastro de hoje, junta ao que já está na venda e diz pelo nome o que não volta', () => {
  const pedir = (produto_id: number, nome: string, mais = {}) => ({ produto_id, nome, unidades: 1, remocoes: [], adicionais: [], observacao: '', ...mais });
  const hoje = [LATA, { ...LANCHE, nome: 'Pão da casa', preco_centavos: 2500, remocoes: ['sem cebola'] }, { ...COMBO, ativo: false }, produto(41, 'Bacon', 2, { vendavel: false })];
  const antes = [linha(LATA, 2), linha(hoje[1]!, 1, { id: 2, ...ESCOLHAS })];
  const { linhas, faltas } = refazer(antes, [
    pedir(3, 'Pão de açaí', { unidades: 2, ...ESCOLHAS }), pedir(3, 'Pão de açaí', { remocoes: ['sem tomate', 'sem cebola'], adicionais: ['Bacon frito'] }), pedir(7, 'Refrigerante lata'), pedir(4, 'Combo'), pedir(41, 'Bacon'), pedir(99, 'Pastel'),
  ], hoje, (qual) => qual.id === 7);
  expect(linhas.map(({ id, produto: { nome, preco_centavos }, unidades, remocoes, adicionais }) => [id, nome, preco_centavos, unidades, remocoes, adicionais])).toEqual([
    [1, 'Refrigerante lata', 700, 2, [], []], [2, 'Pão da casa', 2500, 3, ['sem cebola'], ['Bacon extra']], [3, 'Pão da casa', 2500, 1, ['sem cebola'], []],
  ]);
  expect(faltas).toEqual(['Pão da casa não tem mais “sem tomate”', 'Pão da casa não tem mais “Bacon frito”', 'Refrigerante lata acabou no estoque', 'Combo não está mais à venda', 'Bacon não está mais à venda', 'Pastel não está mais à venda']);
});

it('o que fica no navegador não tem nada do cadastro de clientes, e a venda volta dele: a que não foi enviada, pelo cadastro de hoje, e a que ficou sem resposta, igual ao que foi', () => {
  const guardar = (mais: Partial<Venda>) => JSON.parse(JSON.stringify(interromper(entrega({ nome: 'Rosa', quando: 5, linhas: [linha(LANCHE, 2, ESCOLHAS), linha(LATA)], ...mais }))));
  for (const texto of ['Maria', '4399', 'Flores', '120', 'Centro', 'Rosa']) expect(JSON.stringify(guardar({}))).not.toContain(texto);
  const hoje = [{ ...LANCHE, preco_centavos: 2500, adicionais: [] }, { ...LATA, ativo: false }];
  const { venda: volta, faltas } = retomar(guardar({ envio: 'recusado' }), MARIA, hoje, () => false);
  expect(volta).toMatchObject({ identificador: 'a', tipo: 'entrega', cliente: MARIA, endereco: null, taxa: '8', quando: 5, envio: 'recusado', linhas: [{ unidades: 2, adicionais: [], observacao: 'bem passado' }] });
  expect([calcularTotal(volta), faltas]).toEqual([5800, ['Pão de açaí não tem mais “sem cebola”', 'Pão de açaí não tem mais “Bacon extra”', 'Refrigerante lata não está mais à venda']]);
  const enviada = guardar({ envio: 'sem resposta' });
  expect(montarPedido({ ...retomar(enviada, MARIA, hoje, () => true).venda, endereco: CASA })).toEqual({ ...enviada.enviado, endereco: CASA });
  expect(guardar({ tipo: 'balcao', cliente: null, mesa: '4' })).toMatchObject({ enviado: { nome: 'Rosa', mesa: '4' } });
});

it('acha entre os últimos pedidos do cliente a entrega que tinha entrado, e não uma igual de outro dia nem outra da mesma hora', () => {
  const [antes, hora] = [Date.parse('2026-12-28T22:00:00Z'), '2026-12-28T22:00:30Z'];
  const guardada = interromper(entrega({ quando: antes, linhas: [linha(LANCHE, 1, { ...ESCOLHAS, observacao: 'bem passado ' })] }));
  const pedido = (id: number, mais = {}, item = {}) => ({ id, tipo: 'entrega', criado_em: hora, total_centavos: 3500, itens: [{ produto_id: 3, nome: 'Pão', unidades: 1, ...ESCOLHAS, adicionais: [{ nome: 'Bacon extra' }], ...item }], ...mais }) as unknown as PedidoDoCliente;
  const outros = [pedido(1, { criado_em: '2026-12-28T21:50:00Z' }), pedido(2, { tipo: 'retirada' }), pedido(3, { total_centavos: 3400 }), pedido(4, {}, { remocoes: [] })];
  expect(acharEnviado(outros, guardada)).toBeUndefined();
  expect(acharEnviado([...outros, pedido(5, { criado_em: '2026-12-28T21:59:00Z' })], guardada)?.id).toBe(5); // the clock of the API is a little behind
});

it('diz por que não dá para receber, quando dá para receber depois e para quem é o pedido', () => {
  expect([venda({}), venda({ linhas: [] }), venda({ tipo: 'retirada', nome: ' ' }), venda({ linhas: Array(51).fill(linha(LATA)) }), venda({ linhas: [linha(LATA, 1000)] })].map(porQueNaoRecebe)).toEqual([
    null, 'O pedido está vazio. Toque em um produto para começar.', 'Escreva o nome de quem vem buscar.', 'Cabem até 50 linhas num pedido. Tire alguma e faça outro pedido com ela.', 'Cabem até 999 unidades numa linha. Diminua a quantidade.',
  ]);
  expect([venda({ nome: ' ' }), venda({ nome: 'Rosa' }), venda({ mesa: '4' }), venda({ tipo: 'retirada' })].map(aceitaDepois)).toEqual([false, true, true, true]);
  expect([['Rosa', '4'], ['', '4'], ['Rosa', null], ['', null]].map(([nome, mesa]) => paraQuem({ nome: nome!, mesa: mesa!, tipo: 'retirada' }))).toEqual(['Rosa · Mesa 4', 'Mesa 4', 'Rosa', 'Retirada']);
});
