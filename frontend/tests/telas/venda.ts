import { expect, type Page } from '@playwright/test';
import { abrirPronta, botao } from './cadastro';
import { test as base, tocar } from './caixa';
import { recusa, SESSAO, type Resposta } from './simulacao';

type Produto = { id: number; nome: string; preco_centavos: number; adicionais: { nome: string; preco_centavos: number }[] } & Record<string, unknown>;
export type Enviado = { identificador: string; tipo: string; nome: string; mesa: string | null; total_centavos: number; itens: { produto_id: number; unidades: number; remocoes: string[]; adicionais: string[]; observacao: string }[] };
export const produto = (id: number, nome: string, categoria_id: number | null, preco_centavos: number, mais = {}): Produto => ({
  id, nome, categoria_id, preco_centavos, codigo_de_barras: null, unidade: 'un', tipo: 'unidade', controla_estoque: categoria_id === 2, estoque_minimo: 0, disponivel: null, situacao: 'ok', vendavel: true, ativo: true, remocoes: [], receita: [], adicionais: [], ...mais,
});
const lanche = (id: number, nome: string, preco: number) => produto(id, nome, 1, preco, { remocoes: ['sem cebola', 'sem tomate'], adicionais: [{ nome: 'Bacon extra', preco_centavos: 500, ingrediente_id: null, quantidade: null }] });
/** What the picture of the design shows, and what the sale has to leave out: an ingredient, a product that was turned off and a category with nothing to sell. */
export const PRODUTOS = [
  lanche(4, 'X-salada', 1900), lanche(3, 'X-bacon', 2200), lanche(5, 'X-tudo', 2800), lanche(6, 'X-frango com catupiry', 2400), produto(11, 'Batata frita média', 1, 1800),
  produto(7, 'Refrigerante lata', 2, 700, { codigo_de_barras: '2000000000015', disponivel: 5, estoque_minimo: 2000 }), produto(8, 'Suco de laranja 400 ml', 2, 1100, { codigo_de_barras: '2000000000046', disponivel: 0, situacao: 'esgotado' }),
  produto(9, 'Água sem gás', 2, 400, { disponivel: 3, situacao: 'acabando', estoque_minimo: 6000 }), produto(12, 'Açaí na tigela', null, 1600), produto(13, 'Hambúrguer simples', 1, 1500),
  produto(40, 'Pão', 2, 0, { vendavel: false }), produto(41, 'Cerveja antiga', 2, 800, { ativo: false, codigo_de_barras: '2000000000099' }),
];
export const NA_FILA = ([[45, 'balcao', '', null, 'pronto', 11, false], [42, 'retirada', '', null, 'na_fila', 19, true], [43, 'entrega', 'Carla Mendes', null, 'na_fila', 17, true], [44, 'balcao', 'Rosa', '4', 'na_fila', 12, false], [46, 'retirada', 'Diego', null, 'na_fila', 8, false], [47, 'balcao', '', '7', 'na_fila', 3, false]] as const)
  .map(([numero, tipo, nome, mesa, preparo, minutos, atrasado]) => ({ id: numero * 10, numero, tipo, nome, mesa, preparo, minutos, atrasado }));

/** The API of the sale, over the one of the register, which has the payment. It works out the total and recognizes an order that is sent again. `desvios.pedidos` changes the next answers, as in the other parts of it. */
type Balcao = { produtos: Produto[]; fila: typeof NA_FILA; enviados: Enviado[]; consultas: number };
export const test = base.extend<{ balcao: Balcao }>({
  balcao: async ({ context, loja, api }, usar) => {
    const balcao: Balcao = { produtos: PRODUTOS, fila: NA_FILA, enviados: [], consultas: 0 };
    const registrados = new Map<string, string>();
    loja.pedidos = [];
    const registrar = (corpo: Enviado): Resposta => {
      const total_centavos = corpo.itens.flatMap(({ produto_id, unidades, adicionais }) => {
        const vendido = balcao.produtos.find(({ id }) => id === produto_id)!;
        return [vendido, ...vendido.adicionais.filter(({ nome }) => adicionais.includes(nome))].map(({ preco_centavos }) => preco_centavos * unidades);
      }).reduce((soma, valor) => soma + valor, 0);
      const antes = [...registrados.keys()].indexOf(corpo.identificador);
      if (antes >= 0) return registrados.get(corpo.identificador) === JSON.stringify(corpo) ? { json: loja.pedidos[antes] } : recusa(409, 'Esse identificador já é de outro pedido');
      if (total_centavos !== corpo.total_centavos) return { status: 409, json: { detail: 'O total mudou. Confirme o valor certo com o cliente', total_centavos } };
      registrados.set(corpo.identificador, JSON.stringify(corpo));
      const numero = 48 + loja.pedidos.length;
      const novo = { id: numero * 10, numero, tipo: corpo.tipo, nome: corpo.nome, mesa: null, total_centavos, criado_em: '', pago: false, pagamentos: [] };
      loja.pedidos = [...loja.pedidos, novo];
      return { json: novo };
    };
    Object.assign(api.respostas, {
      '/api/categorias': { json: [[1, 'Lanches', false], [2, 'Bebidas', true], [3, 'Ingredientes', true]].map(([id, nome, controla_estoque], ordem) => ({ id, nome, ordem, controla_estoque })) },
      '/api/estoque/saldos': { json: [[7, 5000, 'ok'], [8, 0, 'esgotado'], [9, 3000, 'acabando']].map(([produto_id, saldo, situacao]) => ({ produto_id, saldo, situacao })) },
      '/api/produtos/mais-vendidos': { json: [3, 4, 5, 6, 11, 7, 8, 9, 12, 13] },
    });
    await context.route(/\/api\/(produtos|pedidos|fila)$/, async (rota) => {
      const [caminho, corpo] = [rota.request().url().split('/').at(-1)!, rota.request().postDataJSON() as Enviado];
      if (caminho === 'pedidos') balcao.enviados.push(corpo);
      if (caminho === 'fila') balcao.consultas += 1;
      const desvio = loja.desvios[caminho];
      const resposta = desvio === 'gravou e caiu' ? undefined : await desvio;
      const certa = resposta !== undefined ? resposta : caminho === 'produtos' ? { json: balcao.produtos } : caminho === 'fila' ? { json: balcao.fila } : registrar(corpo);
      return certa && desvio !== 'gravou e caiu' ? rota.fulfill(certa) : rota.abort();
    });
    await usar(balcao);
  },
});

export const abrir = (page: Page) => abrirPronta(page, '/venda', { ...SESSAO, perfil: 'atendente' });
export const itens = (page: Page) => page.getByRole('list', { name: 'Itens do pedido' }).getByRole('listitem');
export const blocos = (page: Page) => page.getByRole('group', { name: 'Produtos' }).getByRole('button');
export const bloco = (page: Page, nome: string) => blocos(page).filter({ hasText: nome });
export const fila = (page: Page) => page.getByRole('region', { name: 'Fila' }).getByRole('button');
/** Touches a line of the order and then, in its window, one button after the other. */
export const abrirItem = (page: Page, qual: number, ...toques: string[]) => itens(page).nth(qual).getByRole('button').tap().then(() => tocar(page, toques));
export const pedir = async (page: Page, ...nomes: string[]) => { for (const nome of nomes) await bloco(page, nome).tap(); };
/** Reads what the screen explains, and closes it. */
export const atencao = (page: Page, frase: string) => expect(page.getByRole('status').filter({ hasText: 'Atenção.' })).toHaveText(`Atenção. ${frase}`).then(() => botao(page, 'Fechar aviso').tap());
/** The buttons that close the order, and whether each one answers. */
export const conferirBotoes = (page: Page, ...certos: [nome: string, ligado: boolean][]) => {
  const doPedido = page.getByRole('complementary', { name: 'Pedido' }).getByRole('button', { name: /^Receber/ });
  return expect.poll(() => doPedido.evaluateAll((botoes) => botoes.map((cada) => [cada.textContent, !(cada as HTMLButtonElement).disabled]))).toEqual(certos);
};
