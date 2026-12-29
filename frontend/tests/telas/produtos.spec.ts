import { expect, type Locator, type Page } from '@playwright/test';
import { conferirRegrasDoDesign } from './regras';
import { abrirComSessao, aviso, DONO, recusa, test as base, type Resposta } from './simulacao';

type Item = Record<string, unknown> & { id: number; nome: string };
const CATEGORIAS: Item[] = [
  { id: 5, nome: 'Lanches', ordem: 1, controla_estoque: false },
  { id: 2, nome: 'Bebidas', ordem: 2, controla_estoque: true },
  { id: 9, nome: 'Ingredientes', ordem: 7, controla_estoque: true },
];
const FISCAIS = { ncm: null, cest: null, origem: null, csosn: null, cclasstrib: null };
const SIMPLES = { codigo_de_barras: null, custo_centavos: null, unidade: 'un', tipo: 'unidade', estoque_minimo: 0, vendavel: true, ativo: true, remocoes: [], receita: [], adicionais: [], ...FISCAIS };
const CALCULADOS = { controla_estoque: true, disponivel: null, situacao: 'ok' };
/** What the owner registered about the X-bacon, and what the API works out about any product. */
const X_BACON = {
  ...SIMPLES, nome: 'X-bacon', categoria_id: 5, preco_centavos: 2200, custo_centavos: 800, tipo: 'composto', remocoes: ['sem cebola', 'sem tomate'], ncm: '21069090', origem: '0',
  receita: [{ ingrediente_id: 40, quantidade: 1000 }, { ingrediente_id: 41, quantidade: 50 }], adicionais: [{ nome: 'Bacon extra', preco_centavos: 500, ingrediente_id: 41, quantidade: 50 }, { nome: 'Ovo', preco_centavos: 300, ingrediente_id: null, quantidade: null }],
};
const LATA = { ...SIMPLES, nome: 'Refrigerante lata', categoria_id: 2, preco_centavos: 123450, custo_centavos: 320, codigo_de_barras: '2000000000015', estoque_minimo: 1_500 };
const PRODUTOS: Item[] = [
  { id: 41, ...CALCULADOS, ...SIMPLES, nome: 'Bacon', categoria_id: 9, preco_centavos: 0, unidade: 'kg', vendavel: false },
  { id: 12, ...CALCULADOS, ...SIMPLES, nome: 'Guardanapo', categoria_id: null, preco_centavos: 10 },
  { id: 11, ...CALCULADOS, ...SIMPLES, nome: 'Misto quente', categoria_id: 5, preco_centavos: 1000, ativo: false },
  { id: 40, ...CALCULADOS, ...SIMPLES, nome: 'Pão', categoria_id: 9, preco_centavos: 0, vendavel: false },
  { id: 7, ...CALCULADOS, ...LATA },
  { id: 3, ...CALCULADOS, ...X_BACON },
];
const SALDOS = [{ produto_id: 41, saldo: 800, situacao: 'ok' }, { produto_id: 40, saldo: 0, situacao: 'sem_contagem' }, { produto_id: 7, saldo: 48_000, situacao: 'ok' }, { produto_id: 12, saldo: 0, situacao: 'esgotado' }];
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
      const [metodo, [, , lista, numero]] = [rota.request().method(), new URL(rota.request().url()).pathname.split('/') as [string, string, 'categorias' | 'produtos', string?]];
      const desvio = loja.desvios[`${metodo} ${lista}`];
      if (metodo !== 'GET') loja.enviados.push([`${metodo} ${lista}${numero ? `/${numero}` : ''}`, rota.request().postDataJSON()]);
      if (desvio !== undefined && desvio !== 'gravou e caiu') {
        const resposta = await desvio;
        return resposta ? rota.fulfill(resposta) : rota.abort();
      }
      if (metodo !== 'GET') {
        const salvo = { id: Number(numero ?? 100 + loja.enviados.length), ...CALCULADOS, ...rota.request().postDataJSON() };
        loja[lista] = numero ? loja[lista].map((item) => (item.id === salvo.id ? salvo : item)) : [...loja[lista], salvo];
        return desvio ? rota.abort() : rota.fulfill({ status: numero ? 200 : 201, json: salvo });
      }
      return rota.fulfill({ json: loja[lista] });
    });
    await usar(loja);
  },
});

const abrir = async (page: Page) => {
  await abrirComSessao(page, '/produtos', DONO);
  await expect(page.getByText('Carregando…')).toHaveCount(0);
};
const botao = (onde: Page | Locator, nome: string) => onde.getByRole('button', { name: nome, exact: true });
const janela = (page: Page) => page.getByRole('dialog');
const campo = (page: Page, nome: string) => janela(page).getByRole('textbox', { name: nome, exact: true });
const opcao = (onde: Page | Locator, grupo: string, nome: string) => onde.getByRole('radiogroup', { name: grupo }).getByRole('radio', { name: nome, exact: true });
const tabela = (page: Page, nome: string) => page.getByRole('table', { name: nome });
const linhas = (page: Page, nome: string) => tabela(page, nome).locator('tbody tr');
const deuCerto = (page: Page, frase: string) => expect(page.getByRole('status').filter({ hasText: 'Deu certo.' })).toHaveText(`Deu certo. ${frase}`);

for (const width of [1366, 1024]) {
  test(`em ${width} px, a lista, as duas janelas e a loja vazia cumprem as regras do design, com um só botão verde em cada uma`, async ({ page, loja }) => {
    const conferir = async (onde: Locator, verde: string[]) => {
      await conferirRegrasDoDesign(page);
      await expect(onde.locator('.bg-primary:visible')).toHaveText(verde);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), 'nada passa da largura da tela').toBe(width);
    };
    await page.setViewportSize({ width, height: 768 });
    const semEspacos = 'X'.repeat(120);
    loja.produtos = PRODUTOS.map((produto) => (produto.nome === 'Guardanapo' ? { ...produto, nome: semEspacos } : produto));
    await abrir(page);
    await conferir(page.locator('body'), ['Novo produto']);
    if (width === 1366) await page.screenshot({ path: '../docs/telas/produtos.png', animations: 'disabled' });

    await botao(page, semEspacos).click();
    expect(await janela(page).evaluate((el) => el.scrollWidth - el.clientWidth), 'o nome comprido quebra dentro da janela').toBe(0);
    await botao(janela(page), 'Fechar').click();
    await botao(page, 'X-bacon').click();
    loja.desvios['PUT produtos'] = null;
    for (const [preco, erro] of [['dez', 'Digite o preço, como 22,00.'], ['10', `Não deu certo. Não foi salvo. ${SEM_CONEXAO}`]] as const) {
      await campo(page, 'Preço (R$)').fill(preco);
      await botao(janela(page), 'Salvar produto').click();
      await expect(aviso(page)).toHaveText(erro);
      await conferir(janela(page), ['Salvar produto']);
    }
    // What went wrong and the save button stay in view, and no field stops under them.
    for (const nome of ['Nome', 'Nova observação']) {
      await campo(page, nome).focus();
      await expect(aviso(page)).toBeInViewport({ ratio: 1 });
      await expect(botao(janela(page), 'Salvar produto')).toBeInViewport({ ratio: 1 });
      expect(await campo(page, nome).evaluate((el) => { const { x, bottom } = el.getBoundingClientRect(); return document.elementFromPoint(x + 9, bottom - 2) === el; }), `${nome} à vista`).toBe(true);
    }
    await janela(page).evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const [doFim, doPe] = [(await janela(page).getByText('Esta janela não muda a receita').boundingBox())!, (await janela(page).locator('.sticky').boundingBox())!];
    expect(doFim.y + doFim.height, 'o fim do conteúdo aparece acima do botão').toBeLessThanOrEqual(doPe.y);
    await page.keyboard.press('Escape');
    await expect(janela(page)).toContainText(PERGUNTA);
    await conferir(janela(page), []);
    await botao(janela(page), 'Fechar sem salvar').click();
    await botao(page, 'Nova categoria').click();
    await conferir(janela(page), ['Salvar categoria']);

    loja.categorias = loja.produtos = [];
    await page.reload();
    await expect(page.getByText('Comece criando uma categoria')).toBeVisible();
    await conferir(page.locator('body'), ['Nova categoria']);
  });
}

test('a lista tem uma seção por categoria, na ordem da loja, e cada linha diz o preço, o estoque e por que não aparece na venda', async ({ page, loja }) => {
  await abrir(page);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Lanches', 'Bebidas', 'Ingredientes', 'Sem categoria']);
  await expect(page.locator('h2 + span')).toHaveText(['Não controla estoque', 'Controla estoque', 'Controla estoque', 'Controla estoque']);
  const colunas = (nome: string) => tabela(page, nome).getByRole('columnheader');
  await expect(colunas('Lanches')).toHaveText(['Produto', 'Preço']);
  await expect(colunas('Bebidas')).toHaveText(['Produto', 'Preço', 'Em estoque']);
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
  await botao(janela(page), 'Fechar').click();
  await botao(page, 'Refrigerante lata').click();
  loja.categorias = CATEGORIAS.slice(0, 1);
  await botao(janela(page), 'Salvar produto').click();
  await expect(opcao(page, 'Mostrar categoria', 'Todas')).toBeChecked();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Lanches', 'Sem categoria']);
});

test('só com o teclado e o leitor a pessoa cadastra um produto, e a API recebe o que ela escreveu', async ({ page, loja }) => {
  await abrir(page);
  await botao(page, 'Novo produto').press('Enter');
  await expect(campo(page, 'Nome')).toBeFocused();
  await page.keyboard.type(' Suco de uva ');
  await opcao(janela(page), 'Categoria', 'Lanches').focus();
  await expect(campo(page, 'Avisar quando chegar a (un)')).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(opcao(janela(page), 'Categoria', 'Bebidas')).toBeChecked();
  for (const texto of ['1.234,50', '8', '2000000000099']) {
    await page.keyboard.press('Tab');
    await page.keyboard.type(texto);
  }
  // The reader ends with Enter: the code stays in its field and nothing is sent.
  await page.keyboard.press('Enter');
  await expect(campo(page, 'Código de barras')).toHaveValue('2000000000099');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await expect(opcao(janela(page), 'Unidade', 'kg')).toBeChecked();
  await page.keyboard.press('Tab');
  await page.keyboard.type('1,5');
  await page.keyboard.press('Tab');
  // Enter adds the note. One of them is taken out, and the last is only typed: it goes too.
  for (const nota of ['sem gelo', 'sem açúcar', 'sem gelo']) {
    await page.keyboard.type(nota);
    await page.keyboard.press('Enter');
  }
  await expect(janela(page).getByRole('listitem')).toHaveText(['sem geloTirar', 'sem açúcarTirar']);
  await botao(janela(page), 'Tirar sem gelo').press('Enter');
  await expect(campo(page, 'Nova observação')).toBeFocused();
  await page.keyboard.type('com limão');
  await opcao(janela(page), 'Aparece na venda?', 'Sim').press('ArrowRight');
  await opcao(janela(page), 'Está ativo?', 'Sim').press('ArrowRight');
  expect(loja.enviados).toEqual([]);
  await botao(janela(page), 'Salvar produto').press('Enter');

  await expect(janela(page)).toHaveCount(0);
  await deuCerto(page, 'Suco de uva cadastrado.');
  await expect(linhas(page, 'Bebidas')).toHaveCount(2);
  await expect(botao(page, 'Novo produto')).toBeFocused();
  const { receita, adicionais, ...resto } = SIMPLES;
  expect(loja.enviados).toEqual([['POST produtos', { ...resto, receita, adicionais, nome: 'Suco de uva', categoria_id: 2, preco_centavos: 123450, custo_centavos: 800, codigo_de_barras: '2000000000099', unidade: 'kg', estoque_minimo: 1500, remocoes: ['sem açúcar', 'com limão'], vendavel: false, ativo: false }]]);
  await botao(page, 'Fechar aviso').press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

test('o que está errado aparece embaixo de cada campo antes de enviar, e o foco vai para o primeiro', async ({ page, loja }) => {
  await abrir(page);
  await botao(page, 'Novo produto').click();
  await campo(page, 'Nome').press('Enter');
  await expect(campo(page, 'Nome')).toHaveAccessibleDescription('Digite o nome.');
  await expect(campo(page, 'Nome')).toBeFocused();
  await expect(janela(page).getByRole('radiogroup', { name: 'Categoria' })).toHaveAccessibleDescription('Escolha a categoria.');
  await campo(page, 'Nome').fill('Suco de uva');
  await opcao(janela(page), 'Categoria', 'Bebidas').click();
  for (const [nome, frase, errados, certo] of [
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
      await botao(janela(page), 'Salvar produto').click();
      await expect(campo(page, nome), errado).toHaveAccessibleDescription(frase);
      await expect(campo(page, nome), errado).toBeFocused();
    }
    await campo(page, nome).fill(certo);
    await expect(campo(page, nome)).toHaveAccessibleDescription('');
  }
  for (let i = 1; i <= 21; i += 1) {
    await campo(page, 'Nova observação').fill(`sem ${i}`);
    await campo(page, 'Nova observação').press('Enter');
  }
  await botao(janela(page), 'Salvar produto').click();
  await expect(campo(page, 'Nova observação')).toHaveAccessibleDescription('Cabem até 20 observações. Tire alguma.');
  expect(loja.enviados).toEqual([]);
  await botao(janela(page), 'Tirar sem 21').click();
  await botao(janela(page), 'Salvar produto').click();
  await deuCerto(page, 'Suco de uva cadastrado.');
  expect(loja.enviados).toEqual([['POST produtos', { ...NOVO, remocoes: Array.from({ length: 20 }, (_, i) => `sem ${i + 1}`) }]]);
});

test('editar um produto composto manda de volta a receita, os adicionais e o que a tela não mostra, sem mudar nada', async ({ page, loja }) => {
  await abrir(page);
  await tabela(page, 'Lanches').getByText('R$ 22,00').click({ force: true });
  await expect(janela(page).getByRole('heading')).toHaveText('X-bacon');
  await expect(janela(page)).toContainText('Receita: 1 un de Pão, 0,050 kg de Bacon.');
  await expect(janela(page)).toContainText('Adicionais: Bacon extra (R$ 5,00), Ovo (R$ 3,00).');
  await campo(page, 'Preço (R$)').fill('23');
  await botao(janela(page), 'Salvar produto').click();
  await deuCerto(page, 'X-bacon alterado.');
  await expect(linhas(page, 'Lanches')).toContainText(['Misto quente', 'R$ 23,00']);
  await expect(botao(page, 'X-bacon')).toBeFocused();
  // Without touching anything, what was read is written back the same: money, code and minimum. In a category without control the minimum is not seen, and stays.
  await botao(page, 'Refrigerante lata').click();
  await expect(janela(page)).not.toContainText('Receita:');
  await expect(campo(page, 'Avisar quando chegar a (un)')).toHaveValue('1,5');
  await botao(janela(page), 'Salvar produto').click();
  await deuCerto(page, 'Refrigerante lata alterado.');
  await botao(page, 'Refrigerante lata').click();
  await campo(page, 'Avisar quando chegar a (un)').fill('x');
  await opcao(janela(page), 'Categoria', 'Lanches').click();
  await botao(janela(page), 'Salvar produto').click();
  await expect(linhas(page, 'Lanches')).toHaveCount(3);
  await botao(page, 'Guardanapo').click();
  await expect(opcao(janela(page), 'Categoria', 'Sem categoria')).toBeChecked();
  await botao(janela(page), 'Salvar produto').click();
  await deuCerto(page, 'Guardanapo alterado.');
  expect(loja.enviados).toEqual([['PUT produtos/3', { ...X_BACON, preco_centavos: 2300 }], ['PUT produtos/7', LATA], ['PUT produtos/7', { ...LATA, categoria_id: 5 }], ['PUT produtos/12', { ...SIMPLES, nome: 'Guardanapo', categoria_id: null, preco_centavos: 10 }]]);
});

test('a categoria diz o que muda com o controle de estoque, nasce no fim da ordem e guarda a sua ordem quando muda', async ({ page, loja }) => {
  loja.categorias = loja.produtos = [];
  await abrir(page);
  await botao(page, 'Nova categoria').press('Enter');
  await expect(campo(page, 'Nome')).toBeFocused();
  await expect(janela(page)).toContainText('Com controle, a tela mostra quanto tem e avisa quando está acabando, como nas bebidas. Sem controle, vende sem contar, como um lanche feito na hora.');
  await page.keyboard.press('Enter');
  await expect(campo(page, 'Nome')).toHaveAccessibleDescription('Digite o nome.');
  await page.keyboard.type(' Doces ');
  await page.keyboard.press('Enter');
  const controle = janela(page).getByRole('radiogroup', { name: 'Controlar o estoque desta categoria?' });
  await expect(controle).toHaveAccessibleDescription('Escolha sim ou não.');
  await expect(controle.getByRole('radio', { name: 'Sim' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await deuCerto(page, 'Categoria Doces criada.');
  await expect(page.getByText('Nenhum produto nesta categoria. Toque em Novo produto para cadastrar o primeiro.')).toBeVisible();
  await expect(botao(page, 'Nova categoria')).toBeFocused();

  loja.categorias = [...CATEGORIAS];
  await page.reload();
  await botao(page, 'Nova categoria').click();
  await campo(page, 'Nome').fill('bebidas');
  await controle.getByRole('radio', { name: 'Sim' }).click();
  loja.desvios['POST categorias'] = recusa(409, 'Já existe uma categoria com esse nome');
  await botao(janela(page), 'Salvar categoria').click();
  await expect(aviso(page)).toHaveText('Não deu certo. Já existe uma categoria com esse nome');
  await expect(campo(page, 'Nome')).toHaveValue('bebidas');
  loja.desvios = {};
  await campo(page, 'Nome').fill('Sucos');
  await botao(janela(page), 'Salvar categoria').click();
  await deuCerto(page, 'Categoria Sucos criada.');
  await botao(page, 'Editar categoria Bebidas').click();
  await expect(controle.getByRole('radio', { name: 'Sim' })).toBeChecked();
  await controle.getByRole('radio', { name: 'Não' }).click();
  await botao(janela(page), 'Salvar categoria').click();
  await deuCerto(page, 'Categoria Bebidas alterada.');
  await expect(page.locator('h2 + span').nth(1)).toHaveText('Não controla estoque');
  expect(loja.enviados.map(([, dados]) => dados)).toEqual([['Doces', 1, false], ['bebidas', 8, true], ['Sucos', 8, true], ['Bebidas', 2, false]].map(([nome, ordem, controla_estoque]) => ({ nome, ordem, controla_estoque })));
});

test('o que só a API sabe aparece na janela, e sem conexão tentar de novo não cadastra duas vezes', async ({ page, loja }) => {
  await abrir(page);
  // There is already a product with this name, which must stay as it is.
  loja.produtos = [...PRODUTOS, { id: 50, ...CALCULADOS, ...NOVO, preco_centavos: 900 }];
  await page.reload();
  await botao(page, 'Novo produto').click();
  const preencher = async (nome: string) => { await campo(page, 'Nome').fill(nome); await campo(page, 'Preço (R$)').fill('1.234,50'); await opcao(janela(page), 'Categoria', 'Bebidas').click(); };
  const tentar = async (desvio: Loja['desvios'][string], frase: string) => {
    loja.desvios['POST produtos'] = desvio;
    await botao(janela(page), 'Salvar produto').click();
    await expect(aviso(page)).toHaveText(`Não deu certo. ${frase}`);
    await expect(campo(page, 'Preço (R$)')).toHaveValue('1.234,50');
  };
  await preencher('Suco de uva');
  await tentar(recusa(409, 'Este código de barras já é do produto Guaraná'), 'Este código de barras já é do produto Guaraná');
  await tentar(null, `Não foi salvo. ${SEM_CONEXAO}`);
  await tentar('gravou e caiu', `Não foi salvo. ${SEM_CONEXAO}`);
  // Nobody knows if it was saved, so the next attempt looks for it before anything. Without an answer to that, nothing is sent.
  loja.desvios['GET produtos'] = null;
  await campo(page, 'Nome').fill('Suco de uva 1 litro');
  await tentar(undefined, `Não foi salvo. ${SEM_CONEXAO}`);
  loja.desvios = {};
  await botao(janela(page), 'Salvar produto').click();
  await deuCerto(page, 'Suco de uva 1 litro cadastrado.');
  await expect(linhas(page, 'Bebidas')).toHaveText(['Refrigerante lataR$ 1.234,5048 un', 'Suco de uvaR$ 9,00—', 'Suco de uva 1 litroR$ 1.234,50—']);
  expect(loja.enviados.map(([caminho]) => caminho)).toEqual(['POST produtos', 'POST produtos', 'POST produtos', 'PUT produtos/103']);

  // Whoever gives up after a lost answer sees in the list what the API has.
  await botao(page, 'Novo produto').click();
  await preencher('Chá gelado');
  await tentar('gravou e caiu', `Não foi salvo. ${SEM_CONEXAO}`);
  await botao(janela(page), 'Fechar').click();
  await botao(janela(page), 'Fechar sem salvar').click();
  await expect(linhas(page, 'Bebidas')).toHaveCount(4);
  await expect(page.getByText('Deu certo.')).toHaveCount(0);
});

test('fechar com algo digitado pergunta antes, na própria janela, e enquanto salva ela não fecha nem envia duas vezes', async ({ page, loja }) => {
  await abrir(page);
  await botao(page, 'X-bacon').click();
  await page.keyboard.press('Escape');
  await expect(janela(page)).toHaveCount(0);
  await botao(page, 'X-bacon').click();
  await campo(page, 'Nova observação').fill('sem picles');
  // Asked again while it asks, it keeps asking: nothing typed is lost by a second Esc.
  for (const fechar of [() => page.keyboard.press('Escape'), () => botao(janela(page), 'Fechar').click(), () => page.keyboard.press('Escape')]) {
    await fechar();
    await expect(janela(page)).toContainText(PERGUNTA);
    await expect(botao(janela(page), 'Continuar editando')).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await expect(campo(page, 'Nova observação')).toHaveValue('sem picles');
  await expect(campo(page, 'Nome')).toBeFocused();
  await botao(janela(page), 'Fechar').click();
  await botao(janela(page), 'Fechar sem salvar').click();
  await expect(janela(page)).toHaveCount(0);
  await expect(botao(page, 'X-bacon')).toBeFocused();
  expect(loja.enviados).toEqual([]);

  await botao(page, 'X-bacon').click();
  await expect(campo(page, 'Nova observação')).toHaveValue('');
  let responder = (_: Resposta) => {};
  loja.desvios['PUT produtos'] = new Promise((resolve) => { responder = resolve; });
  await campo(page, 'Preço (R$)').fill('30');
  await campo(page, 'Preço (R$)').press('Enter');
  await expect(botao(janela(page), 'Salvando…')).toBeVisible();
  await botao(janela(page), 'Salvando…').click({ force: true });
  await botao(janela(page), 'Fechar').click();
  await expect(janela(page)).toBeVisible();
  await expect(janela(page)).not.toContainText(PERGUNTA);
  responder({ json: {} });
  await deuCerto(page, 'X-bacon alterado.');
  expect(loja.enviados).toHaveLength(1);
});

test('sem os dados a tela diz o que houve, tentar de novo leva o foco ao título, e uma resposta atrasada não desfaz a lista', async ({ page, api, loja }) => {
  loja.desvios['GET produtos'] = null;
  await abrir(page);
  await expect(aviso(page)).toHaveText(`Não deu certo. ${SEM_CONEXAO}`);
  loja.desvios = {};
  await botao(page, 'Tentar de novo').press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(linhas(page, 'Lanches')).toHaveCount(2);

  // The first save asks for the list and waits; the second one gets its list at once.
  const responder = api.segurar('/api/estoque/saldos');
  for (const preco of ['30', '31']) {
    await botao(page, 'X-bacon').click();
    await campo(page, 'Preço (R$)').fill(preco);
    await botao(janela(page), 'Salvar produto').click();
    await expect(janela(page)).toHaveCount(0);
    await expect.poll(() => api.pedidos.filter((pedido) => pedido.url().endsWith('saldos')).length).toBeGreaterThan(preco === '30' ? 3 : 4);
    api.respostas['/api/estoque/saldos'] = { json: SALDOS };
  }
  await expect(tabela(page, 'Lanches')).toContainText('R$ 31,00');
  responder({ json: [] });
  await page.evaluate(() => fetch('/api/eu').catch(() => {}));
  await expect(tabela(page, 'Lanches')).toContainText('R$ 31,00');
  await expect(tabela(page, 'Bebidas')).toContainText('48 un');
});
