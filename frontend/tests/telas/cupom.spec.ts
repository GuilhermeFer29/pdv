import { expect, type Page } from '@playwright/test';
import { botao, conferirTela, janela, segurar, SEM_CONEXAO, teclar } from './cadastro';
import { tocar as tocarNaVenda } from './caixa';
import { abrir as abrirFila, assentar, firmar, pedido, test as naFila, tocar } from './fila';
import { abrir as abrirVenda, itens, pedir, test as naVenda } from './venda';

const TRACO = '-'.repeat(48);
const LOJA = '              Lanchonete da Praça';
const FIM = [TRACO, '       Este papel não é documento fiscal'];
const DO_CLIENTE = [
  LOJA, 'Pedido 42                       28/12/2026 19:11', TRACO,
  '1x X-bacon                              R$ 22,00', '   mais Bacon extra                      R$ 5,00', '2x Refrigerante lata                    R$ 18,00', TRACO,
  'Taxa de entrega                          R$ 6,00', 'Total                                   R$ 51,00', TRACO,
  'Maria Lima', '(43) 99999-0000', 'Rua das Flores, 10, Centro', 'Apto 31', 'Portão azul', 'RECEBER R$ 51,00', ...FIM,
];
const DA_COZINHA = ['Pedido 42', 'Entrega · Maria Lima                       19:11', TRACO, '1x X-bacon', '   SEM CEBOLA', '   SEM TOMATE', '   MAIS BACON EXTRA', '   “bem passado”', '2x Refrigerante lata'];

const papel = (page: Page) => janela(page).getByRole('region');
const impresso = (page: Page) => papel(page).locator('.whitespace-pre');
const conferirPapel = (page: Page, certas: string[]) => expect.poll(() => impresso(page).allTextContents()).toEqual(certas);
const escolher = async (page: Page, via: string) => (await firmar(page, page.getByRole('radio', { name: via }))).check();
/** The window of the browser that prints is not opened in a test: it only counts how many times it was asked for. */
const simularImpressora = (page: Page) => page.addInitScript(() => { Object.assign(window, { impressas: 0, print: () => { Object.assign(window, { impressas: (window as unknown as { impressas: number }).impressas + 1 }); } }); });
const conferirImpressas = async (page: Page, quantas: number) => expect(await page.evaluate('impressas')).toBe(quantas);
/** Each page that the browser prints, in millimeters. */
const lerFolhas = async (page: Page) => [...(await page.pdf({ preferCSSPageSize: true })).toString('latin1').matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((folha) => folha.slice(1).map((pontos) => Math.round((Number(pontos) / 72) * 25.4)));
/** On the paper goes only the receipt, in black, with the 48 letters in the 72 mm that the printer reaches. */
const conferirImpressao = async (page: Page, certas: string[]) => {
  await page.emulateMedia({ media: 'print' });
  expect((await page.locator('body').innerText()).split('\n')).toEqual(certas);
  const medidas = await page.locator('body > div:visible').evaluate((el) => {
    const linhas = [...el.children].map((linha) => { const texto = document.createRange(); texto.selectNodeContents(linha); return texto.getBoundingClientRect(); });
    const milimetros = (pixels: number) => Math.round((pixels / 96) * 25.4);
    return { largura: milimetros(el.getBoundingClientRect().width), de: milimetros(Math.min(...linhas.map(({ left }) => left))), ate: milimetros(Math.max(...linhas.map(({ right }) => right))), tinta: getComputedStyle(el).color, fundo: getComputedStyle(document.body).backgroundColor };
  });
  expect(medidas).toEqual({ largura: 80, de: 4, ate: 76, tinta: 'rgb(0, 0, 0)', fundo: 'rgba(0, 0, 0, 0)' });
  await page.emulateMedia({ media: null });
  expect(await lerFolhas(page)).toEqual([[80, 297]]);
};

naFila.describe('na fila', () => {
  const doPedido = (page: Page, numero: number) => botao(page, new RegExp(`^Pedido ${numero} `));
  const verCupom = async (page: Page, numero: number) => { await doPedido(page, numero).tap(); await tocar(page, 'Ver cupom'); };
  naFila.beforeEach(({ page, loja: _ }) => simularImpressora(page));

  naFila('as duas vias aparecem como saem no papel, linha por linha, e ver e imprimir não chamam a API de novo', async ({ page, loja }) => {
    await page.clock.resume(); // the check of accessibility waits by the clock of the page
    await abrirFila(page);
    await verCupom(page, 42);
    await conferirPapel(page, DO_CLIENTE);
    Object.assign(loja, { lidos: [] });
    for (const [i, [via, foto, certas]] of ([['Cupom do cliente', 'cliente', DO_CLIENTE], ['Via da cozinha', 'cozinha', DA_COZINHA]] as const).entries()) {
      await escolher(page, via);
      await conferirPapel(page, [...certas]);
      await expect(papel(page)).toHaveAccessibleName(via);
      await conferirTela(page, janela(page), ['Imprimir']);
      expect(await papel(page).evaluate((el) => el.scrollWidth - el.clientWidth), 'o papel inteiro cabe na janela').toBe(0);
      const letras = await impresso(page).evaluateAll((todas) => todas.map((linha) => [linha.textContent!, getComputedStyle(linha).fontSize]));
      expect(letras.filter(([, tamanho]) => tamanho === '32px').map(([texto]) => texto)).toEqual(foto === 'cliente' ? ['RECEBER R$ 51,00'] : certas.filter((_, qual) => qual !== 1 && qual !== 2)); // twice the 16 px of the others
      await page.screenshot({ path: `../docs/telas/cupom-${foto}.png`, animations: 'disabled' });
      await conferirImpressas(page, i);
      await tocar(page, 'Imprimir');
      await conferirImpressas(page, i + 1);
      await conferirImpressao(page, [...certas]);
    }
    expect([loja.lidos.filter((lido) => lido !== 'fila'), loja.enviados]).toEqual([[], []]);
    await tocar(page, 'Fechar');
    await expect(janela(page).getByRole('heading', { level: 2 })).toHaveText('Pedido 42');
    expect(await lerFolhas(page)).toEqual([[216, 279]]); // any other screen goes on in the paper of whoever prints it
  });

  naFila('trinta itens, com nome comprido e troco, saem inteiros, e "Imprimir" fica à vista', async ({ page, loja }) => {
    const nomes = ['Hambúrguer artesanal de costela com queijo coalho', ...Array.from({ length: 29 }, (_, i) => `Produto ${i + 2}`)];
    loja.pedidos = [pedido(48, 8, {
      nome: 'João', mesa: '4', total_centavos: 30_000, pagamento: 'pago', pagamentos: [{ forma: 'dinheiro', valor_centavos: 30_000, recebido_centavos: 35_000, troco_centavos: 5000 }],
      itens: nomes.map((nome) => ({ nome, unidades: 1, total_centavos: 1000, remocoes: [], adicionais: [], observacao: '' })),
    })];
    await abrirFila(page);
    await verCupom(page, 48);
    const doCliente = [
      LOJA, 'Pedido 48                       28/12/2026 19:22', TRACO, '1x Hambúrguer artesanal de costela com  R$ 10,00', '   queijo coalho', ...nomes.slice(1).map((nome) => `${`1x ${nome}`.padEnd(40)}R$ 10,00`), TRACO,
      'Total                                  R$ 300,00', 'Dinheiro                               R$ 300,00', 'Recebido                               R$ 350,00', 'Troco                                   R$ 50,00', ...FIM,
    ];
    await conferirPapel(page, doCliente);
    await conferirImpressao(page, doCliente);
    await impresso(page).last().scrollIntoViewIfNeeded();
    for (const peca of [impresso(page).last(), botao(janela(page), 'Imprimir')]) await expect(peca).toBeInViewport({ ratio: 1 });
    await escolher(page, 'Via da cozinha');
    await conferirPapel(page, ['Pedido 48', 'Balcão · João · Mesa 4                     19:22', TRACO, '1x Hambúrguer artesanal', '   de costela com queijo', '   coalho', ...nomes.slice(1).map((nome) => `1x ${nome}`)]);
  });

  naFila('se o pedido não chega, a janela diz e deixa tentar de novo, e a resposta atrasada de um não aparece no cupom de outro', async ({ page, loja }) => {
    await abrirFila(page);
    await doPedido(page, 42).tap();
    await expect(janela(page).getByText('Total')).toBeVisible();
    loja.desvios['GET pedidos/420'] = null;
    await tocar(page, 'Ver cupom', { errado: SEM_CONEXAO });
    await expect(botao(janela(page), 'Imprimir')).toHaveCount(0);
    loja.desvios = {};
    await tocar(page, 'Ler o pedido de novo');
    await conferirPapel(page, DO_CLIENTE);
    await tocar(page, 'Fechar');
    const soltar = segurar(loja.desvios, 'GET pedidos/420');
    await tocar(page, 'Ver cupom');
    await expect(janela(page)).toContainText('Carregando…');
    await tocar(page, ['Fechar', 'Fechar']);
    await expect(doPedido(page, 42)).toBeFocused();
    await verCupom(page, 45);
    await expect(papel(page)).toContainText('Pedido 45');
    soltar();
    await assentar(page);
    await expect(papel(page)).toContainText('Pedido 45');
    expect(loja.enviados).toEqual([]);
  });
});

naVenda.describe('na venda', () => {
  const pagarComPix = (page: Page, numero: number) => tocarNaVenda(page, ['Receber R$ 22,00', 'Pix'], { certo: `Pedido ${numero} pago em Pix e enviado para a cozinha.` });
  naVenda.beforeEach(async ({ page, balcao: _, api }) => {
    for (const numero of [48, 49]) api.respostas[`/api/pedidos/${numero}0`] = { json: pedido(numero, 0) };
    await simularImpressora(page);
    await abrirVenda(page);
    await pedir(page, 'X-bacon');
  });

  naVenda('o aviso do pedido registrado traz "Ver cupom", e uma impressão que falha não impede a próxima venda nem registra o pedido de novo', async ({ page, balcao }) => {
    await pagarComPix(page, 48);
    await tocarNaVenda(page, 'Ver cupom');
    await expect(papel(page)).toContainText('Pedido 48');
    await tocarNaVenda(page, 'Imprimir');
    await teclar(page, '2000000000015', 'Enter'); // a code that is read now prints nothing, sells nothing and closes nothing
    await teclar(page, 'F9');
    await conferirImpressas(page, 1);
    await page.evaluate(() => { window.print = () => { throw new Error('sem impressora'); }; });
    await tocarNaVenda(page, 'Imprimir', { errado: 'Este aparelho não abriu a impressão. O pedido continua registrado.' });
    await expect(papel(page)).toContainText('Pedido 48');
    await teclar(page, 'Escape');
    await expect(botao(page, 'Ver cupom')).toBeFocused();
    await expect(itens(page)).toHaveCount(0);
    expect(balcao.enviados).toHaveLength(1);
    await pedir(page, 'X-bacon');
    await expect(botao(page, 'Ver cupom')).toHaveCount(0);
    await pagarComPix(page, 49);
    await tocarNaVenda(page, 'Ver cupom');
    await expect(papel(page)).toContainText('Pedido 49');
    expect(balcao.enviados).toHaveLength(2);
  });

  for (const [width, height] of [[1920, 1080], [1366, 768], [1024, 768], [360, 740]] as const) {
    naVenda(`em ${width} px, quem insiste em "Ver cupom" não imprime, e quem insiste em "Fechar" não vende nada`, async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await pagarComPix(page, 48);
      await page.setViewportSize({ width, height });
      const { y: altura } = (await botao(page, 'Ver cupom').boundingBox())!;
      await tocarNaVenda(page, 'Ver cupom');
      await expect(papel(page)).toContainText('Pedido 48');
      const imprimir = (await botao(page, 'Imprimir').boundingBox())!;
      expect(imprimir.y + imprimir.height, '"Imprimir" fica acima de onde o dedo está').toBeLessThan(altura);
      await conferirTela(page, janela(page), ['Imprimir']);
      const fechar = (await botao(page, 'Fechar').boundingBox())!;
      for (let vez = 0; vez < 2; vez += 1) await page.touchscreen.tap(fechar.x + fechar.width / 2, fechar.y + fechar.height / 2);
      await conferirImpressas(page, 0);
      await expect(janela(page)).toHaveCount(0);
      await expect(itens(page)).toHaveCount(0);
    });
  }
});
