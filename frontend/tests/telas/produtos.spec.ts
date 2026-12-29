import { expect, type Locator, type Page } from '@playwright/test';
import { conferirRegrasDoDesign } from './regras';
import { abrirComSessao, aviso, DONO, FORA_DO_AR, recusa, test as base, type Resposta } from './simulacao';

type Item = Record<string, unknown> & { id: number; nome: string };
const CATEGORIAS: Item[] = ([[5, 'Lanches', 1, false], [2, 'Bebidas', 2, true], [9, 'Ingredientes', 7, true]] as const).map(([id, nome, ordem, controla_estoque]) => ({ id, nome, ordem, controla_estoque }));
const SIMPLES = { codigo_de_barras: null, custo_centavos: null, unidade: 'un', tipo: 'unidade', estoque_minimo: 0, vendavel: true, ativo: true, remocoes: [], receita: [], adicionais: [], ncm: null, cest: null, origem: null, csosn: null, cclasstrib: null };
const CALCULADOS = { controla_estoque: true, disponivel: null, situacao: 'ok' };
/** What the owner registered about the X-bacon, and what the API works out about any product. */
const X_BACON = {
  ...SIMPLES, nome: 'X-bacon', categoria_id: 5, preco_centavos: 2200, custo_centavos: 800, tipo: 'composto', remocoes: ['sem cebola', 'sem tomate'], ncm: '21069090', origem: '0',
  receita: [{ ingrediente_id: 40, quantidade: 1000 }, { ingrediente_id: 41, quantidade: 50 }], adicionais: [{ nome: 'Bacon extra', preco_centavos: 500, ingrediente_id: 41, quantidade: 50 }, { nome: 'Ovo', preco_centavos: 300, ingrediente_id: null, quantidade: null }],
};
const LATA = { ...SIMPLES, nome: 'Refrigerante lata', categoria_id: 2, preco_centavos: 123450, custo_centavos: 320, codigo_de_barras: '2000000000015', estoque_minimo: 1_500 };
const PRODUTOS: Item[] = [
  { id: 41, nome: 'Bacon', categoria_id: 9, preco_centavos: 0, unidade: 'kg', vendavel: false }, { id: 12, nome: 'Guardanapo', categoria_id: null, preco_centavos: 10 },
  { id: 11, nome: 'Misto quente', categoria_id: 5, preco_centavos: 1000, ativo: false, vendavel: false }, { id: 40, nome: 'Pão', categoria_id: 9, preco_centavos: 0, vendavel: false },
  { id: 7, ...LATA }, { id: 3, ...X_BACON },
].map((produto) => ({ ...CALCULADOS, ...SIMPLES, ...produto }));
const SALDOS = [{ produto_id: 41, saldo: 800, situacao: 'ok' }, { produto_id: 40, saldo: 0, situacao: 'sem_contagem' }, { produto_id: 7, saldo: 48_000, situacao: 'ok' }, { produto_id: 12, saldo: 0, situacao: 'esgotado' }].map((saldo) => ({ nome: 'Produto', categoria_id: null, unidade: 'un', estoque_minimo: 0, ...saldo })); // whole, because whoever is in passes by the stock before coming here
const NOVO = { ...SIMPLES, nome: 'Suco de uva', categoria_id: 2, preco_centavos: 123450 };
const SEM_CONEXAO = 'Não foi possível falar com o sistema. Confira a internet e tente de novo.';
const PERGUNTA = 'O que você digitou ainda não foi salvo. Quer fechar assim mesmo?';

/** The API of the products with a memory of its own. `desvios` changes the next answers: a refusal, a lost connection (null) or a record that is saved and whose answer is lost. */
type Loja = { categorias: Item[]; produtos: Item[]; enviados: [string, unknown][]; desvios: Record<string, Resposta | Promise<Resposta> | 'gravou e caiu' | undefined> };
const test = base.extend<{ loja: Loja }>({
  loja: async ({ context, api }, usar) => {
    const loja: Loja = { categorias: [...CATEGORIAS], produtos: [...PRODUTOS], enviados: [], desvios: {} };
    api.respostas['/api/estoque/saldos'] = { json: SALDOS };
    await context.route(/\/api\/(categorias|produtos)(\/\d+)?$/, async (rota) => {
      const [metodo, corpo] = [rota.request().method(), rota.request().postDataJSON() as Item | null];
      const [lista, numero] = new URL(rota.request().url()).pathname.split('/').slice(2) as ['categorias' | 'produtos', string?];
      const desvio = loja.desvios[`${metodo} ${lista}`];
      if (corpo) loja.enviados.push([`${metodo} ${lista}${numero ? `/${numero}` : ''}`, corpo]);
      const resposta = desvio === 'gravou e caiu' ? undefined : await desvio;
      if (resposta !== undefined) return resposta ? rota.fulfill(resposta) : rota.abort();
      const salvo = { id: Number(numero ?? 100 + loja.enviados.length), ...CALCULADOS, ...corpo } as Item;
      if (corpo) loja[lista] = numero ? loja[lista].map((item) => (item.id === salvo.id ? salvo : item)) : [...loja[lista], salvo];
      return desvio ? rota.abort() : rota.fulfill({ json: corpo ? salvo : loja[lista] });
    });
    await usar(loja);
  },
});

const abrir = (page: Page) => abrirComSessao(page, '/produtos', DONO);
const botao = (onde: Page | Locator, nome: string | RegExp) => onde.getByRole('button', { name: nome, exact: true });
const janela = (page: Page) => page.getByRole('dialog');
const campo = (page: Page, nome: string) => janela(page).getByRole('textbox', { name: nome, exact: true }).first(); // the extras have a name and a price too, further down
const opcao = (onde: Page | Locator, grupo: string, nome: string) => onde.getByRole('radiogroup', { name: grupo }).getByRole('radio', { name: nome, exact: true });
const tabela = (page: Page, nome: string) => page.getByRole('table', { name: nome });
const linhas = (page: Page, nome: string) => tabela(page, nome).locator('tbody tr');
const deuCerto = (page: Page, frase: string) => expect(page.getByRole('status').filter({ hasText: 'Deu certo.' })).toHaveText(`Deu certo. ${frase}`);
/** Waits until the page has dealt with every answer already given. */
const assentar = (page: Page) => page.evaluate(() => fetch('/api/eu').catch(() => {}));
/** Touches the save button of the open window and, when it should be saved, reads the notice. */
const salvar = async (page: Page, frase?: string) => {
  await botao(janela(page), /^Salvar /).click();
  if (frase) await deuCerto(page, frase);
};
/** Presses the keys that have a name and types everything else. */
const teclar = async (page: Page, ...passos: string[]) => {
  for (const passo of passos) await (/^(Tab|Enter|Escape|Arrow\w+)$/.test(passo) ? page.keyboard.press(passo) : page.keyboard.type(passo));
};

test.beforeEach(({ page, loja: _ }) => abrir(page));

for (const width of [1366, 1024]) {
  test(`em ${width} px, a lista, as duas janelas e a loja vazia cumprem as regras do design, com um só botão verde em cada uma`, async ({ page, loja }) => {
    const conferir = async (onde: Locator, verde: string[]) => {
      await conferirRegrasDoDesign(page);
      await expect(onde.locator('.bg-primary:visible')).toHaveText(verde);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), 'nada passa da largura da tela').toBe(width);
    };
    await page.setViewportSize({ width, height: 768 });
    await expect(tabela(page, 'Lanches')).toBeVisible();
    await conferir(page.locator('body'), ['Novo produto']);
    if (width === 1366) await page.screenshot({ path: '../docs/telas/produtos.png', animations: 'disabled' });

    await botao(page, 'X-bacon').click();
    loja.desvios['PUT produtos'] = null;
    for (const [preco, erro] of [['dez', 'Digite o preço, como 22,00.'], ['10', `Não deu certo. Não foi salvo. ${SEM_CONEXAO}`]] as const) {
      await campo(page, 'Preço (R$)').fill(preco);
      await salvar(page);
      await expect(aviso(page)).toHaveText(erro);
      await conferir(janela(page), ['Salvar produto']);
    }
    // From the name to the save button, twenty-eight stops, what has the focus is never under what went wrong, which stays in view.
    await campo(page, 'Nome').focus();
    for (let i = 1; i <= 28; i += 1) {
      await teclar(page, 'Tab');
      expect(await page.locator(':focus').evaluate((el) => { const { x, bottom, width } = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(x + width / 2, bottom - 2)); }), `parada ${i} à vista`).toBe(true);
    }
    await expect(botao(janela(page), 'Salvar produto')).toBeFocused();
    await expect(aviso(page)).toBeInViewport({ ratio: 1 });
    expect(await janela(page).evaluate((el) => { el.scrollTop = el.scrollHeight; return el.querySelector('.sticky')!.getBoundingClientRect().top - el.querySelector('[name="por-adicional"]')!.getBoundingClientRect().bottom; }), 'o fim do conteúdo aparece acima do botão').toBeGreaterThanOrEqual(0);
    await teclar(page, 'Escape');
    await conferir(janela(page).filter({ hasText: PERGUNTA }), []);
    await botao(janela(page), 'Fechar sem salvar').click();
    await botao(page, 'Nova categoria').click();
    await conferir(janela(page), ['Salvar categoria']);
    expect(await janela(page).evaluate((el) => { el.querySelector('h2')!.textContent = 'X'.repeat(120); return el.scrollWidth - el.clientWidth; }), 'um nome comprido quebra dentro da janela').toBe(0);

    loja.categorias = loja.produtos = [];
    await page.reload();
    await expect(page.getByText('Comece criando uma categoria')).toBeVisible();
    await conferir(page.locator('body'), ['Nova categoria']);
  });
}

test('a lista tem uma seção por categoria, na ordem da loja, e cada linha diz o preço, o estoque e por que não aparece na venda', async ({ page, loja }) => {
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Lanches', 'Bebidas', 'Ingredientes', 'Sem categoria']);
  await expect(page.locator('h2 + span')).toHaveText(['Não controla estoque', 'Controla estoque', 'Controla estoque', 'Controla estoque']);
  await expect(tabela(page, 'Lanches').getByRole('columnheader')).toHaveText(['Produto', 'Preço']);
  await expect(tabela(page, 'Bebidas').getByRole('columnheader')).toHaveText(['Produto', 'Preço', 'Em estoque']);
  await expect(linhas(page, 'Lanches')).toHaveText(['Misto quenteFora da vendaR$ 10,00', 'X-baconR$ 22,00']);
  await expect(linhas(page, 'Bebidas')).toHaveText(['Refrigerante lataR$ 1.234,5048 un']);
  await expect(linhas(page, 'Ingredientes')).toHaveText(['BaconIngredienteR$ 0,000,800 kg', 'PãoIngredienteR$ 0,00Sem contagem']);
  await expect(linhas(page, 'Sem categoria')).toHaveText(['GuardanapoR$ 0,100 un']);

  // The arrows filter. A category that leaves the API takes its filter with it.
  await opcao(page, 'Mostrar categoria', 'Todas').focus();
  for (const nome of ['Lanches', 'Bebidas']) {
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('heading', { level: 2 })).toHaveText([nome]);
  }
  await botao(page, 'Novo produto').click();
  await expect(opcao(janela(page), 'Categoria', 'Bebidas')).toBeChecked();
  await teclar(page, 'Escape');
  await botao(page, 'Refrigerante lata').click();
  loja.categorias = CATEGORIAS.slice(0, 1);
  await salvar(page);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Lanches', 'Sem categoria']);
  await expect(opcao(page, 'Mostrar categoria', 'Todas')).toBeChecked();
});

test('só com o teclado e o leitor a pessoa cadastra um produto, e a API recebe o que ela escreveu', async ({ page, loja }) => {
  await botao(page, 'Novo produto').press('Enter');
  await page.keyboard.type(' Suco de uva ');
  await opcao(janela(page), 'Categoria', 'Lanches').focus();
  // The reader ends with Enter: the code stays in its field and nothing is sent.
  await teclar(page, 'ArrowRight', 'Tab', '1.234,50', 'Tab', '8', 'Tab', '2000000000099', 'Enter');
  // The unit is the next one, kg. Then Enter adds the note, once. One of them is taken out, and the last is only typed: it goes too.
  await teclar(page, 'Tab', 'ArrowRight', 'Tab', '1,5', 'Tab', 'sem gelo', 'Enter', 'sem açúcar', 'Enter', 'sem gelo', 'Enter');
  await expect(janela(page).getByRole('listitem')).toHaveText(['sem geloTirar', 'sem açúcarTirar']);
  await botao(janela(page), 'Tirar sem gelo').press('Enter');
  await expect(campo(page, 'Nova observação')).toBeFocused();
  await page.keyboard.type('com limão');
  await opcao(janela(page), 'Aparece na venda?', 'Sim').press('ArrowRight');
  await opcao(janela(page), 'Está ativo?', 'Sim').press('ArrowRight');
  // Everything is right, and even so the reader does not save where its code does not belong: the window stays.
  for (const lugar of [opcao(janela(page), 'Unidade', 'kg'), campo(page, 'Nome')]) {
    await lugar.focus();
    await teclar(page, '7891000100103', 'Enter');
  }
  await botao(janela(page), 'Salvar produto').press('Enter');
  await deuCerto(page, 'Suco de uva 7891000100103 cadastrado.');
  await expect(linhas(page, 'Bebidas')).toHaveCount(2);
  await expect(botao(page, 'Novo produto')).toBeFocused();
  expect(loja.enviados).toEqual([['POST produtos', { ...NOVO, nome: 'Suco de uva 7891000100103', custo_centavos: 800, codigo_de_barras: '2000000000099', unidade: 'kg', estoque_minimo: 1500, remocoes: ['sem açúcar', 'com limão'], vendavel: false, ativo: false }]]);
  await botao(page, 'Fechar aviso').press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

test('o que está errado aparece embaixo de cada campo antes de enviar, e o foco vai para o primeiro', async ({ page, loja }) => {
  await botao(page, 'Novo produto').click();
  await expect(aviso(page)).toHaveCount(0);
  await salvar(page);
  await expect(janela(page).getByRole('radiogroup', { name: 'Categoria' })).toHaveAccessibleDescription('Escolha a categoria.');
  await opcao(janela(page), 'Categoria', 'Bebidas').click();
  for (const [nome, frase, errados, certo] of [
    ['Nome', 'Digite o nome.', ['', '  '], 'Suco de uva'],
    ['Preço (R$)', 'Digite o preço, como 22,00.', ['', 'dez', '1,234', '-5'], '1.234,50'],
    ['Preço (R$)', 'O maior preço é R$ 999.999,99.', ['1.000.000'], '1234,5'],
    ['Preço de custo (R$)', 'Digite o custo, como 8,50, ou deixe vazio.', ['x'], ''],
    ['Preço de custo (R$)', 'O maior preço é R$ 999.999,99.', ['1000000'], ''],
    ['Código de barras', 'O código tem de 4 a 14 números. Confira ou deixe vazio.', ['123', '123456789012345', '12a45'], ''],
    ['Avisar quando chegar a (un)', 'Digite só o número, como 6 ou 1,5.', ['1.500', 'x'], ''],
    ['Avisar quando chegar a (un)', 'A maior quantidade é 999999,999.', ['1000000'], ''],
  ] as const) {
    for (const errado of errados) {
      await campo(page, nome).fill(errado);
      await salvar(page);
      await expect(campo(page, nome), errado).toHaveAccessibleDescription(frase);
      await expect(campo(page, nome), errado).toBeFocused();
    }
    await campo(page, nome).fill(certo);
    await expect(campo(page, nome)).toHaveAccessibleDescription('');
  }
  await campo(page, 'Nova observação').focus();
  for (let i = 1; i <= 21; i += 1) await teclar(page, `sem ${i}`, 'Enter');
  await salvar(page);
  await expect(campo(page, 'Nova observação')).toHaveAccessibleDescription('Cabem até 20 observações. Tire alguma.');
  expect(loja.enviados).toEqual([]);
  await botao(janela(page), 'Tirar sem 21').click();
  await salvar(page, 'Suco de uva cadastrado.');
  expect(loja.enviados).toEqual([['POST produtos', { ...NOVO, remocoes: Array.from({ length: 20 }, (_, i) => `sem ${i + 1}`) }]]);
});

test('editar um produto composto manda de volta a receita, os adicionais e o que a tela não mostra, sem mudar nada', async ({ page, loja }) => {
  await tabela(page, 'Lanches').getByText('R$ 22,00').click({ force: true });
  await expect(janela(page).getByRole('heading')).toHaveText('X-bacon');
  expect(await janela(page).getByRole('group').getByRole('textbox').evaluateAll((campos) => campos.map((cada) => (cada as HTMLInputElement).value)), 'a receita e os adicionais').toEqual(['1', '0,050', '', 'Bacon extra', '5,00', '0,050', 'Ovo', '3,00', '']);
  // What is made of others has no stock of its own to warn about, wherever it is.
  for (const nome of ['Bebidas', 'Lanches']) {
    await opcao(janela(page), 'Categoria', nome).click();
    await expect(campo(page, 'Avisar quando chegar a (un)')).toHaveCount(0);
  }
  await campo(page, 'Preço (R$)').fill('23');
  await salvar(page, 'X-bacon alterado.');
  await expect(linhas(page, 'Lanches')).toContainText(['Misto quente', 'R$ 23,00']);
  await expect(botao(page, 'X-bacon')).toBeFocused();
  // What was read is written back the same: money, code and minimum. In a category without control the minimum is not seen, and stays.
  await botao(page, 'Refrigerante lata').click();
  await expect(campo(page, 'Avisar quando chegar a (un)')).toHaveValue('1,5');
  await campo(page, 'Avisar quando chegar a (un)').fill('x');
  await opcao(janela(page), 'Categoria', 'Lanches').click();
  await salvar(page);
  await expect(linhas(page, 'Lanches')).toHaveCount(3);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused(); // the row that opened the window went to another section
  await botao(page, 'Guardanapo').click();
  await expect(campo(page, 'Avisar quando chegar a (un)')).toHaveValue('');
  await salvar(page, 'Guardanapo alterado.');
  expect(loja.enviados).toEqual([['PUT produtos/3', { ...X_BACON, preco_centavos: 2300 }], ['PUT produtos/7', { ...LATA, categoria_id: 5 }], ['PUT produtos/12', { ...SIMPLES, nome: 'Guardanapo', categoria_id: null, preco_centavos: 10 }]]);
});

test('a categoria diz o que muda com o controle de estoque, nasce no fim da ordem e guarda a sua ordem quando muda', async ({ page, loja }) => {
  loja.categorias = loja.produtos = [];
  await abrir(page);
  await botao(page, 'Nova categoria').press('Enter');
  await expect(janela(page)).toContainText('Com controle, a tela mostra quanto tem e avisa quando está acabando, como nas bebidas. Sem controle, vende sem contar, como um lanche feito na hora.');
  await teclar(page, 'Enter');
  await expect(campo(page, 'Nome')).toHaveAccessibleDescription('Digite o nome.');
  await teclar(page, ' Doces ', 'Enter');
  const controle = janela(page).getByRole('radiogroup', { name: 'Controlar o estoque desta categoria?' });
  await expect(controle).toHaveAccessibleDescription('Escolha sim ou não.');
  await controle.getByRole('radio', { name: 'Sim' }).and(page.locator(':focus')).press('ArrowRight');
  await teclar(page, 'Enter');
  await deuCerto(page, 'Categoria Doces criada.');
  await expect(page.getByText('Nenhum produto nesta categoria. Toque em Novo produto para cadastrar o primeiro.')).toBeVisible();
  await expect(botao(page, 'Nova categoria')).toBeFocused();
  await botao(page, 'Nova categoria').click();
  await campo(page, 'Nome').fill('doces');
  await controle.getByRole('radio', { name: 'Sim' }).click();
  loja.desvios['POST categorias'] = recusa(409, 'Já existe uma categoria com esse nome');
  await salvar(page);
  await expect(aviso(page)).toHaveText('Não deu certo. Já existe uma categoria com esse nome');
  loja.desvios = {};
  await campo(page, 'Nome').fill('Sucos');
  await salvar(page, 'Categoria Sucos criada.');
  await botao(page, 'Editar categoria Doces').click();
  await expect(controle.getByRole('radio', { name: 'Não' })).toBeChecked();
  await controle.getByRole('radio', { name: 'Sim' }).click();
  await salvar(page, 'Categoria Doces alterada.');
  await expect(page.locator('h2 + span')).toHaveText(['Controla estoque', 'Controla estoque']);
  expect(loja.enviados.map(([, dados]) => dados)).toEqual([['Doces', 1, false], ['doces', 2, true], ['Sucos', 2, true], ['Doces', 1, true]].map(([nome, ordem, controla_estoque]) => ({ nome, ordem, controla_estoque })));
});

test('o que só a API sabe aparece na janela, e sem conexão tentar de novo não cadastra duas vezes', async ({ page, api, loja }) => {
  loja.produtos = [...PRODUTOS, { id: 50, ...CALCULADOS, ...NOVO, preco_centavos: 900 }]; // it has the name of the new one, and must stay as it is
  await page.reload();
  await botao(page, 'Novo produto').click();
  const preencher = async (nome: string) => {
    await campo(page, 'Nome').fill(nome);
    await campo(page, 'Preço (R$)').fill('1.234,50');
    await opcao(janela(page), 'Categoria', 'Bebidas').click();
  };
  const tentar = async (desvio: Loja['desvios'][string], frase: string) => {
    loja.desvios['POST produtos'] = desvio;
    await salvar(page);
    await expect(aviso(page)).toHaveText(`Não deu certo. ${frase}`);
    await expect(campo(page, 'Preço (R$)')).toHaveValue('1.234,50');
  };
  await preencher('Suco de uva');
  await tentar(recusa(409, 'Este código de barras já é do produto Guaraná'), 'Este código de barras já é do produto Guaraná');
  for (const desvio of [null, FORA_DO_AR, 'gravou e caiu'] as const) await tentar(desvio, `Não foi salvo. ${SEM_CONEXAO}`);
  // Nobody knows if it was saved, so the next attempt looks for it before anything. Without an answer to that, nothing is sent.
  loja.desvios['GET produtos'] = null;
  await campo(page, 'Nome').fill('Suco de uva 1 litro');
  await tentar(undefined, `Não foi salvo. ${SEM_CONEXAO}`);
  loja.desvios = { 'PUT produtos': recusa(422, 'Recusado') };
  await tentar(undefined, 'Recusado');
  loja.desvios = {};
  await salvar(page, 'Suco de uva 1 litro cadastrado.');
  await expect(linhas(page, 'Bebidas')).toHaveText(['Refrigerante lataR$ 1.234,5048 un', 'Suco de uvaR$ 9,00—', 'Suco de uva 1 litroR$ 1.234,50—']);
  expect(loja.enviados.map(([caminho]) => caminho)).toEqual([...Array(4).fill('POST produtos'), ...Array(2).fill('PUT produtos/104')]);

  // Whoever gives up after a lost answer sees in the list what the API has, and the next product is another one.
  await botao(page, 'Novo produto').click();
  await preencher('Chá gelado');
  await tentar('gravou e caiu', `Não foi salvo. ${SEM_CONEXAO}`);
  loja.desvios = { 'PUT produtos': recusa(422, 'Recusado') };
  await tentar(undefined, 'Recusado');
  const responder = api.segurar('/api/estoque/saldos');
  for (const nome of ['Fechar', 'Fechar sem salvar']) await botao(janela(page), nome).click();
  await expect(page.getByText('Carregando…')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  responder({ json: SALDOS });
  await expect(linhas(page, 'Bebidas')).toHaveCount(4);
  await expect(page.getByText('Deu certo.')).toHaveCount(0);
  await botao(page, 'Novo produto').click();
  await preencher('Mate');
  await salvar(page);
  await expect(linhas(page, 'Bebidas')).toHaveCount(5);
});

test('fechar com algo digitado pergunta antes, na própria janela', async ({ page }) => {
  await botao(page, 'X-bacon').click();
  await teclar(page, 'Escape');
  await expect(janela(page)).toHaveCount(0);
  await botao(page, 'X-bacon').click();
  await campo(page, 'Nova observação').fill('sem picles');
  // Asked again while it asks, it keeps asking: nothing typed is lost by a second Esc.
  for (const comEsc of [true, false, true]) {
    await (comEsc ? teclar(page, 'Escape') : botao(janela(page), 'Fechar').click());
    await expect(janela(page)).toContainText(PERGUNTA);
    await expect(botao(janela(page), 'Continuar editando')).toBeFocused();
  }
  await teclar(page, 'Enter');
  await expect(campo(page, 'Nova observação')).toHaveValue('sem picles');
  await expect(campo(page, 'Nome')).toBeFocused();
  for (const nome of ['Fechar', 'Fechar sem salvar']) await botao(janela(page), nome).click();
  await expect(botao(page, 'X-bacon')).toBeFocused();

  await botao(page, 'X-bacon').click();
  await expect(campo(page, 'Nova observação')).toHaveValue('');
});

test('a janela não fecha nem envia duas vezes até a lista nova chegar, e ninguém abre um registro velho', async ({ page, api, loja }) => {
  await botao(page, 'X-bacon').click();
  await campo(page, 'Preço (R$)').fill('25');
  const [responder, antes] = [api.segurar('/api/estoque/saldos'), api.pedidos.length];
  await botao(janela(page), 'Salvar produto').press('Space');
  await expect.poll(() => api.pedidos.length, 'salvou, e a lista está a caminho').toBeGreaterThan(antes);
  await botao(janela(page), 'Salvando…').click({ force: true });
  await botao(janela(page), 'Fechar').click();
  await assentar(page);
  await expect(janela(page).filter({ hasNotText: PERGUNTA })).toBeVisible();
  await expect(page.getByText('Deu certo.')).toHaveCount(0);
  responder({ json: SALDOS });
  await deuCerto(page, 'X-bacon alterado.');
  await botao(page, 'X-bacon').click();
  await campo(page, 'Nome').fill('X-bacon duplo');
  // Saved without the list: the notice says so, and the failure is in the place of the old list.
  loja.desvios['GET categorias'] = null;
  await salvar(page, 'X-bacon duplo alterado.');
  await expect(aviso(page)).toHaveText(`Não deu certo. ${SEM_CONEXAO}`);
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  expect(loja.enviados).toEqual([['PUT produtos/3', { ...X_BACON, preco_centavos: 2500 }], ['PUT produtos/3', { ...X_BACON, nome: 'X-bacon duplo', preco_centavos: 2500 }]]);
});

test('sem os dados a tela diz o que houve, tentar de novo leva o foco ao título, e uma busca atrasada não desfaz a lista', async ({ page, loja }) => {
  loja.desvios['GET produtos'] = null;
  await abrir(page);
  await expect(aviso(page)).toHaveText(`Não deu certo. ${SEM_CONEXAO}`);
  loja.desvios = {};
  await botao(page, 'Tentar de novo').press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(linhas(page, 'Lanches')).toHaveCount(2);

  // An answer from before the last search changes nothing when it arrives. In development React opens the screen twice, so there are two searches.
  let soltar = () => Promise.resolve();
  await page.route('**/api/estoque/saldos', (rota) => { soltar = () => rota.fulfill({ json: [] }); }, { times: 1 });
  await page.reload();
  await expect(tabela(page, 'Bebidas')).toContainText('48 un');
  await soltar();
  await assentar(page);
  await expect(tabela(page, 'Bebidas')).toContainText('48 un');
});
