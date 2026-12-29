import { expect, type Page } from '@playwright/test';
import type { Saldo } from '../../src/api/produtos';
import { abrirPronta, botao, campo, conferirErros, conferirTela, deuCerto, fecharSemSalvar, janela, linhas, PERGUNTA, salvar, segurar, SEM_CONEXAO, teclar, titulo, type Desvio } from './cadastro';
import { aviso, DONO, recusa, test as base } from './simulacao';

const ATENDENTE = { ...DONO, nome: 'Bia Lima', perfil: 'atendente' };
const CATEGORIAS = ([[5, 'Lanches', 1, false], [2, 'Bebidas', 2, true], [9, 'Ingredientes', 7, true]] as const).map(([id, nome, ordem, controla_estoque]) => ({ id, nome, ordem, controla_estoque }));
const situar = (saldo: number, minimo: number): Saldo['situacao'] => (saldo <= 0 ? 'esgotado' : saldo <= minimo ? 'acabando' : 'ok');
const SALDOS: Saldo[] = ([[8, 'Água mineral', 2, 'un', 5000, 12_000], [41, 'Bacon', 9, 'kg', 1250, 1000], [12, 'Guardanapo', null, 'un', 300_000, 0], [40, 'Pão', 9, 'un', null, 20_000], [7, 'Refrigerante lata', 2, 'un', 48_000, 12_000], [6, 'Suco de laranja', 2, 'un', 0, 6000]] as const)
  .map(([produto_id, nome, categoria_id, unidade, saldo, estoque_minimo]) => ({ produto_id, nome, categoria_id, unidade, saldo: saldo ?? 0, estoque_minimo, situacao: saldo === null ? 'sem_contagem' : situar(saldo, estoque_minimo) }));
// The newest first, as in the API. The second one is of 22:05 in Brasília, and already of the next day in Greenwich.
const MOVIMENTOS = ([['cancelamento', 2000, 'Cliente desistiu', '2026-12-29T17:35:00.123456Z'], ['venda', -2000, '', '2026-12-29T01:05:00Z'], ['perda', -1000, 'Venceu', '2026-12-28T12:00:00Z'], ['contagem', 0, '', '2026-12-28T11:00:00Z'], ['entrada', 24_000, 'Compra do dia', '2026-12-05T11:00:00Z']] as const)
  .map(([tipo, quantidade, motivo, criado_em], i) => ({ id: 90 - i, produto_id: 7, tipo, quantidade, motivo, criado_em, registrado_por: i ? 'Davi Reis' : 'Bia Lima', pedido_id: tipo === 'venda' ? 345 : null }));

/** The book of the API with a memory of its own. `desvios` changes the next answers: "POST", "saldos" or "movimentos". */
type Livro = { saldos: Saldo[]; movimentos: Record<string, unknown>[]; enviados: [string, unknown][]; desvios: Record<string, Desvio> };
const test = base.extend<{ livro: Livro }>({
  hasTouch: true,
  timezoneId: 'Asia/Tokyo', // the clock is the one of the store, wherever the browser thinks it is
  livro: async ({ context, api }, usar) => {
    const livro: Livro = { saldos: SALDOS, movimentos: MOVIMENTOS, enviados: [], desvios: {} };
    api.respostas['/api/categorias'] = { json: CATEGORIAS };
    await context.route((url) => url.pathname.startsWith('/api/estoque/'), async (rota) => {
      const [url, corpo] = [new URL(rota.request().url()), rota.request().postDataJSON() as { produto_id: number; quantidade: number; motivo: string } | null];
      const lista = url.pathname.split('/')[3]!;
      if (corpo) livro.enviados.push([lista, corpo]);
      const desvio = livro.desvios[corpo ? 'POST' : lista];
      const resposta = desvio === 'gravou e caiu' ? undefined : await desvio;
      if (resposta !== undefined) return resposta ? rota.fulfill(resposta) : rota.abort();
      if (!corpo) return rota.fulfill({ json: lista === 'saldos' ? livro.saldos : livro.movimentos.filter(({ produto_id }) => String(produto_id) === url.searchParams.get('produto_id')) });
      const antes = livro.saldos.find(({ produto_id }) => produto_id === corpo.produto_id)!.saldo;
      const quantidade = lista === 'contagens' ? corpo.quantidade - antes : lista === 'perdas' ? -corpo.quantidade : corpo.quantidade;
      const movimento = { ...corpo, id: 100 + livro.enviados.length, tipo: lista.replace('contagens', 'contagem').replace(/s$/, ''), quantidade, criado_em: '2026-12-29T18:00:00Z', registrado_por: 'Davi Reis', pedido_id: null };
      livro.movimentos = [movimento, ...livro.movimentos];
      livro.saldos = livro.saldos.map((linha) => (linha.produto_id === corpo.produto_id ? { ...linha, saldo: antes + quantidade, situacao: situar(antes + quantidade, linha.estoque_minimo) } : linha));
      return desvio === 'gravou e caiu' ? rota.abort() : rota.fulfill({ status: 201, json: movimento });
    });
    await usar(livro);
  },
});

const abrir = (page: Page, quem = DONO) => abrirPronta(page, '/estoque', quem);
const secoes = (page: Page) => page.getByRole('main').getByRole('heading', { level: 2 });
const opcao = (page: Page, grupo: string, nome: string) => page.getByRole('radiogroup', { name: grupo }).getByRole('radio', { name: nome, exact: true });
const movimentos = (page: Page) => janela(page).getByRole('listitem');
const previsao = (page: Page, frase: string) => expect(janela(page).getByRole('status').filter({ hasText: /./ }).first()).toHaveText(frase);
/** Opens a product and, with it, one of its three forms, already with the quantity if there is one. */
const lancar = async (page: Page, produto: string, tipo: string, quanto = '') => {
  await botao(page, produto).tap();
  await botao(janela(page), tipo).tap();
  await janela(page).getByLabel(/^Quanto/).fill(quanto);
};
const duvida = (o_que: string, antes = 'Não deu certo. ', depois = '') => `${antes}Não dá para saber se a ${o_que} foi gravada, porque a resposta não chegou. Confira os últimos movimentos antes de lançar de novo.${depois}`;

for (const width of [1366, 1024]) {
  test(`em ${width} px, a lista, a janela e o formulário cumprem as regras do design, com no máximo um botão verde`, async ({ page, livro }) => {
    await page.setViewportSize({ width, height: 768 });
    await abrir(page);
    await expect(linhas(page)).toHaveCount(6);
    await conferirTela(page, page.locator('body'), []);
    if (width === 1366) await page.screenshot({ path: '../docs/telas/estoque.png', animations: 'disabled' });
    livro.saldos = [{ ...SALDOS[1]!, nome: 'X'.repeat(120), saldo: -999_999_999, situacao: 'esgotado' }]; // the longest words and the greatest numbers that the API takes, first in the three buttons and then in a form without an answer
    livro.movimentos = [{ ...MOVIMENTOS[2], produto_id: 41, quantidade: -999_999_999, motivo: 'Y'.repeat(200), registrado_por: 'Z'.repeat(120) }];
    await page.reload();
    await botao(page, 'X'.repeat(120)).tap();
    await expect(movimentos(page)).toHaveCount(1);
    await conferirTela(page, janela(page), []);
    await expect(janela(page).locator('.sticky'), 'sem nada para salvar, a janela não tem rodapé').toBeHidden();
    await botao(janela(page), 'Perda').tap();
    await campo(page, 'Quanto se perdeu (kg)').fill('999999,999');
    await campo(page, 'Motivo').fill('Venceu');
    await expect(campo(page, 'Motivo')).toHaveAttribute('maxlength', '200'); // the limit of the API
    livro.desvios.POST = null;
    await salvar(page);
    await expect(aviso(page)).toHaveText(duvida('perda'));
    await previsao(page, 'De -999999,999 kg para -1999999,998 kg');
    await conferirTela(page, janela(page), ['Salvar perda']);
  });
}

test('só entram as categorias que controlam estoque, uma seção para cada, com quanto tem, o mínimo e a situação em palavra', async ({ page, livro }) => {
  await abrir(page, ATENDENTE);
  await expect(secoes(page)).toHaveText(['Bebidas', 'Ingredientes', 'Sem categoria']);
  await expect(page.getByRole('radiogroup', { name: 'Mostrar categoria' }).locator('label')).toHaveText(['Todas', 'Bebidas', 'Ingredientes']);
  await expect(page.getByRole('table', { name: 'Bebidas' }).getByRole('columnheader')).toHaveText(['Produto', 'Em estoque', 'Mínimo']);
  await expect(linhas(page)).toHaveText(['Água mineral5 unAcabando12 un', 'Refrigerante lata48 un12 un', 'Suco de laranja0 unEsgotado6 un', 'Bacon1,250 kg1,000 kg', 'PãoSem contagem20 un', 'Guardanapo300 un0 un']);
  await opcao(page, 'Mostrar categoria', 'Todas').focus();
  await teclar(page, 'ArrowRight', 'ArrowRight');
  await expect(secoes(page)).toHaveText(['Ingredientes']);
  await opcao(page, 'Mostrar produtos', 'Só o que precisa de atenção').tap();
  await expect(linhas(page)).toHaveText(['PãoSem contagem20 un']);
  await opcao(page, 'Mostrar categoria', 'Todas').tap();
  await expect(secoes(page)).toHaveText(['Bebidas', 'Ingredientes']);
  await expect(linhas(page).getByRole('button')).toHaveText(['Água mineral', 'Suco de laranja', 'Pão']);
  livro.saldos = SALDOS.filter(({ nome }) => nome === 'Refrigerante lata');
  await page.reload();
  await expect(page.getByText('Nenhum produto nesta categoria ainda. O cadastro é na tela Produtos.')).toHaveCount(1);
  await opcao(page, 'Mostrar produtos', 'Só o que precisa de atenção').tap();
  await expect(page.getByText('Nada precisa de atenção aqui. Tudo está acima do mínimo.')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  livro.saldos = [];
  await page.reload();
  await expect(page.getByText('Nenhum produto com estoque ainda. Na tela Produtos, o dono cria uma categoria que controla estoque, como Bebidas, e cadastra os produtos dentro dela.')).toBeVisible();
  await expect(page.getByRole('radiogroup')).toHaveCount(0);
});

test('só com o teclado o atendente lança a compra do dia, a janela diz antes como vai ficar, e a lista mostra o que está na API', async ({ page, livro }) => {
  await abrir(page, ATENDENTE);
  await botao(page, 'Água mineral').press('Enter');
  await expect(botao(janela(page), 'Entrada')).toBeFocused();
  await expect(janela(page).getByRole('button')).toHaveText(['Fechar', 'Entrada', 'Perda']); // the count is only for the owner
  await expect(janela(page)).toContainText('Nenhum movimento ainda.');
  await teclar(page, 'Enter', '12');
  await previsao(page, 'De 5 un para 17 un');
  await teclar(page, 'Tab', ' Compra do dia ', 'Enter');
  await deuCerto(page, 'Entrada de 12 un em Água mineral.');
  await expect(botao(page, 'Água mineral')).toBeFocused();
  await expect(linhas(page).first()).toHaveText('Água mineral17 un12 un');
  expect(livro.enviados).toEqual([['entradas', { produto_id: 8, quantidade: 12_000, motivo: 'Compra do dia' }]]);
});

test('a perda pede o motivo e a contagem, só do dono, diz a diferença antes de gravar', async ({ page, livro }) => {
  await abrir(page);
  await lancar(page, 'Bacon', 'Perda', '0,250');
  await previsao(page, 'De 1,250 kg para 1,000 kg');
  await conferirErros(page, [[campo(page, 'Motivo'), 'Diga o motivo, como venceu ou caiu no chão.', ['', '  '], 'Venceu']]);
  await salvar(page, 'Perda de 0,250 kg em Bacon.');
  await expect(linhas(page).nth(3)).toHaveText('Bacon1,000 kgAcabando1,000 kg');
  await lancar(page, 'Água mineral', 'Contagem');
  for (const [contado, frase] of [['3', 'De 5 un para 3 un. Faltam 2 un.'], ['4', 'De 5 un para 4 un. Falta 1 un.'], ['12', 'De 5 un para 12 un. Sobram 7 un.'], ['5', 'A contagem bate com o sistema: 5 un.'], ['0', 'De 5 un para 0 un. Faltam 5 un.']] as const) {
    await campo(page, 'Quanto tem agora (un)').fill(contado);
    await previsao(page, frase);
  }
  await salvar(page, 'Contagem de 0 un em Água mineral.');
  await expect(linhas(page).first()).toHaveText('Água mineral0 unEsgotado12 un');
  await lancar(page, 'Pão', 'Contagem', '30'); // what was never counted has nothing to be compared with
  await previsao(page, 'Primeiro lançamento deste produto: fica com 30 un.');
  await salvar(page, 'Contagem de 30 un em Pão.');
  expect(livro.enviados).toEqual([['perdas', { produto_id: 41, quantidade: 250, motivo: 'Venceu' }], ['contagens', { produto_id: 8, quantidade: 0, motivo: '' }], ['contagens', { produto_id: 40, quantidade: 30_000, motivo: '' }]]);
});

test('a quantidade errada tem a sua frase embaixo do campo, e nada é enviado', async ({ page, livro }) => {
  await abrir(page);
  const [frase, zero, inteira] = ['Digite só o número, como 12 ou 1,250.', 'Digite uma quantidade maior que zero.', 'Este produto é contado inteiro. Digite um número sem vírgula, como 12.'];
  await lancar(page, 'Água mineral', 'Entrada');
  const quanto = campo(page, 'Quanto entrou (un)');
  await conferirErros(page, [[quanto, frase, ['', 'dez', '-1', '1.250'], '2'], [quanto, zero, ['0'], '2'], [quanto, inteira, ['1,5', '0,250'], '2'], [quanto, 'A maior quantidade é 999999,999.', ['1000000'], '2,000']]);
  await quanto.fill('dez');
  await expect(janela(page)).not.toContainText('De 5 un');
  await botao(janela(page), 'Voltar').tap();
  await botao(janela(page), 'Contagem').tap();
  await expect(campo(page, 'Quanto tem agora (un)')).toHaveValue('');
  await conferirErros(page, [[campo(page, 'Quanto tem agora (un)'), inteira, ['1,5'], '0']]);
  await fecharSemSalvar(page);
  await lancar(page, 'Bacon', 'Entrada');
  await conferirErros(page, [[campo(page, 'Quanto entrou (kg)'), zero, ['0,000'], '1,250']]);
  expect(livro.enviados).toEqual([]);
});

test('a janela mostra os últimos movimentos com o dia, a hora, o tipo, a quantidade com sinal, o motivo e quem fez, e sem eles oferece tentar de novo', async ({ page, livro }) => {
  await abrir(page);
  livro.desvios.movimentos = null;
  await page.getByText('48 un').tap({ force: true });
  await expect(janela(page).getByRole('heading')).toHaveText(['Refrigerante lata', 'Últimos movimentos']);
  await expect(aviso(page)).toHaveText(`Os movimentos não apareceram. ${SEM_CONEXAO}`);
  await expect(janela(page).getByRole('button')).toHaveText(['Fechar', 'Tentar de novo']); // without knowing how much there is, nothing is written
  const responder = segurar(livro.desvios, 'movimentos');
  await botao(janela(page), 'Tentar de novo').press('Enter');
  await expect(janela(page).getByRole('heading', { name: 'Últimos movimentos' })).toBeFocused();
  await expect(janela(page).getByText('Carregando os movimentos…')).toBeVisible();
  responder();
  await expect(movimentos(page)).toHaveText(['Venda cancelada+2 un29/12/2026 14:35 Bia LimaCliente desistiu', 'Venda-2 un28/12/2026 22:05 Davi Reis', 'Perda-1 un28/12/2026 09:00 Davi ReisVenceu', 'Contagem0 un28/12/2026 08:00 Davi Reis', 'Entrada+24 un05/12/2026 08:00 Davi ReisCompra do dia']);
  await expect(janela(page)).toContainText('48 un');
});

test('se a resposta da entrada se perde, a janela diz que não sabe, busca de novo os movimentos e só envia outra vez se a pessoa mandar', async ({ page, livro }) => {
  await abrir(page);
  await lancar(page, 'Água mineral', 'Entrada', '12');
  livro.desvios.POST = 'gravou e caiu';
  const responder = segurar(livro.desvios, 'movimentos');
  await salvar(page);
  await expect(aviso(page)).toHaveText(duvida('entrada'));
  await expect(janela(page)).not.toContainText('5 un'); // what was there before is not shown as if it were now
  responder();
  await expect(movimentos(page)).toHaveText(['Entrada+12 un29/12/2026 15:00 Davi Reis']);
  await previsao(page, 'De 17 un para 29 un'); // it did get in: what will be is counted from what there is now
  await expect(campo(page, 'Quanto entrou (un)')).toHaveValue('12');
  expect(livro.enviados).toHaveLength(1);
  livro.desvios = { POST: null, movimentos: null }; // without the movements either, the window does not say how it will be
  await salvar(page);
  await expect(aviso(page)).toHaveText([`Os movimentos não apareceram. ${SEM_CONEXAO}`, duvida('entrada')]);
  await expect(janela(page)).not.toContainText('para 29 un');
  livro.desvios = {};
  await botao(janela(page), 'Tentar de novo').tap();
  await previsao(page, 'De 17 un para 29 un');
  await botao(janela(page), 'Voltar').tap();
  await expect(aviso(page)).toHaveText(duvida('entrada')); // it is still true while the person looks for it
  await botao(janela(page), 'Entrada').tap(); // another attempt, refused, says nothing about the one that may have got in
  await campo(page, 'Quanto entrou (un)').fill('12');
  livro.desvios.POST = recusa(422, 'Recusado');
  await salvar(page);
  await expect(aviso(page)).toHaveText('Não deu certo. Recusado');
  await botao(janela(page), 'Fechar').tap();
  await expect(aviso(page)).toHaveText(duvida('entrada', '', ' Quer fechar assim mesmo?'));
  await botao(janela(page), 'Fechar assim mesmo').tap();
  await expect(titulo(page)).toBeFocused();
  await expect(linhas(page).first()).toHaveText('Água mineral17 un12 un');
  expect(livro.enviados).toHaveLength(3);
});

test('a contagem sem resposta pode ser enviada de novo, porque repetir não muda o saldo', async ({ page, livro }) => {
  await abrir(page);
  await lancar(page, 'Água mineral', 'Contagem', '3');
  livro.desvios.POST = 'gravou e caiu';
  await salvar(page);
  await expect(aviso(page)).toHaveText(`Não deu certo. Não foi salvo. ${SEM_CONEXAO}`);
  await previsao(page, 'A contagem bate com o sistema: 3 un.');
  livro.desvios = {};
  await salvar(page, 'Contagem de 3 un em Água mineral.');
  await expect(linhas(page).first()).toHaveText('Água mineral3 unAcabando12 un');
  expect(livro.enviados).toEqual(Array(2).fill(['contagens', { produto_id: 8, quantidade: 3000, motivo: '' }]));
});

test('o que só a API sabe aparece na janela sem perder o que foi digitado, dois toques enviam uma vez, e fechar com algo digitado pergunta antes', async ({ page, livro }) => {
  await abrir(page);
  livro.saldos = SALDOS.slice(0, 5); // after the list was read, its category stopped controlling the stock
  await lancar(page, 'Suco de laranja', 'Entrada');
  await teclar(page, 'Escape'); // nothing was typed yet
  await expect(janela(page)).toHaveCount(0);
  await lancar(page, 'Suco de laranja', 'Entrada', '6');
  livro.desvios.POST = recusa(422, 'A categoria deste produto não controla estoque');
  await salvar(page);
  await expect(aviso(page)).toHaveText('Não deu certo. A categoria deste produto não controla estoque');
  await teclar(page, 'Escape');
  await expect(janela(page)).toContainText(PERGUNTA);
  await botao(janela(page), 'Continuar editando').tap();
  await expect(campo(page, 'Quanto entrou (un)')).toHaveValue('6');
  livro.saldos = SALDOS;
  const responder = segurar(livro.desvios, 'POST');
  await salvar(page);
  await botao(janela(page), 'Salvando…').tap({ force: true });
  responder();
  await deuCerto(page, 'Entrada de 6 un em Suco de laranja.');
  await expect(linhas(page).nth(2)).toHaveText('Suco de laranja6 unAcabando6 un');
  expect(livro.enviados).toHaveLength(2);
});
