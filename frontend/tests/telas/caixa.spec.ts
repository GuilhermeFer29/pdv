import { expect, type Page } from '@playwright/test';
import { abrir, abrirComoDono, ABERTO, AGORA, botao, conferirTela, deuCerto, ESPERADO, janela, linhas, naoSabe, segurar, SEM_CONEXAO, teclar, tocar, test, valor } from './caixa';
import { aviso, recusa } from './simulacao';

const SANGRIA = 'Tirar dinheiro do caixa (sangria)';
const SUPRIMENTO = 'Pôr dinheiro no caixa (suprimento)';
const VAZIA = 'O caixa está fechado. Conte o dinheiro que já está na gaveta e toque em Abrir caixa.';
const motivo = (page: Page) => janela(page).getByLabel('Motivo');
const conta = (page: Page) => janela(page).locator('dl > div');
const movimento = (tipo: string, valor_centavos: number, motivo: string) => ['caixa/movimentos', { identificador: expect.stringMatching(/^[\da-f-]{36}$/), tipo, valor_centavos, motivo }];

for (const width of [1366, 1024]) {
  test(`em ${width} px, o caixa aberto, fechado e cada janela cumprem as regras do design e cabem na tela, com um só botão verde`, async ({ page, loja }) => {
    await page.setViewportSize({ width, height: 768 });
    await abrirComoDono(page);
    await conferirTela(page, page.locator('body'), ['Fechar caixa']);
    if (width === 1366) await page.screenshot({ path: '../docs/telas/caixa.png', animations: 'disabled' });
    await botao(page, SANGRIA).tap();
    await tocar(page, '5', 'Tirar R$ 0,05 do caixa');
    await conferirTela(page, janela(page), ['Tirar R$ 0,05 do caixa']);
    await tocar(page, 'Fechar');
    await botao(page, 'Fechar caixa').tap();
    await conferirTela(page, janela(page), ['Continuar com R$ 0,00']);
    await tocar(page, 'Continuar com R$ 0,00');
    await conferirTela(page, janela(page), ['Fechar caixa com R$ 0,00']);
    await tocar(page, 'Fechar caixa com R$ 0,00');
    await conferirTela(page, janela(page).filter({ hasText: 'Faltou' }), []);
    await tocar(page, 'Fechar');
    loja.pedidos = [];
    await page.reload();
    await expect(page.getByText(VAZIA)).toBeVisible();
    await conferirTela(page, page.locator('body'), ['Abrir caixa']);
    await botao(page, 'Abrir caixa').tap();
    await conferirTela(page, janela(page), ['Abrir caixa com R$ 0,00']);
  });
}

test('fechado, o botão pergunta quanto há na gaveta e abre; aberto, a tela diz desde quando, quem abriu e com quanto', async ({ page, loja }) => {
  loja.caixa = null;
  await abrir(page);
  await expect(page.getByText(VAZIA)).toBeVisible();
  await expect(botao(page, SANGRIA)).toHaveCount(0);
  await botao(page, 'Abrir caixa').press('Enter');
  await teclar(page, '10000', 'Enter');
  await deuCerto(page, 'Caixa aberto por Davi Reis, com R$ 100,00 na gaveta.');
  await expect(botao(page, 'Fechar caixa')).toBeFocused();
  await expect(page.locator('dl > div')).toHaveText(['Aberto por Davi Reis28/12/2026 às 08:02', 'Dinheiro na gaveta ao abrirR$ 100,00']);

  // Lost on the way: the same value goes again, and the register that is already open is the one that stays.
  loja.caixa = null;
  await page.reload();
  await botao(page, 'Abrir caixa').tap();
  loja.desvios['caixa/abrir'] = 'entrou e caiu';
  await tocar(page, '5', '0', '00', 'Abrir caixa com R$ 50,00');
  await naoSabe(page, 'Não sabemos se o caixa abriu.');
  loja.desvios = {};
  await tocar(page, 'Tentar de novo');
  await deuCerto(page, 'Caixa aberto por Davi Reis, com R$ 50,00 na gaveta.');
  expect(loja.enviados).toEqual([10_000, 5000, 5000].map((fundo_centavos) => ['caixa/abrir', { fundo_centavos }]));
});

test('os pedidos a receber dizem o número, para quem, há quanto tempo e o valor, e o tempo anda sozinho', async ({ page, loja }) => {
  await page.clock.install({ time: AGORA });
  await abrir(page);
  await expect(linhas(page)).toHaveText(['Pedido 9Retirada3 diasR$ 23,50Receber', 'Pedido 47Maria Lima2 h 5 minR$ 1.234,50Receber', 'Pedido 48João · Mesa 48 minR$ 51,00Receber']);
  await page.clock.runFor(60_000);
  await expect(linhas(page).last()).toContainText('9 min');
  loja.pedidos = [];
  await page.reload();
  await expect(page.getByText('Nenhum pedido a receber. O que ficar para pagar depois aparece aqui.')).toBeVisible();
});

test('a sangria e o suprimento pedem o valor e o motivo, pelo toque e pelo teclado, e uma recusa guarda o que foi digitado', async ({ page, loja }) => {
  await abrir(page);
  await botao(page, SANGRIA).tap();
  await tocar(page, 'Tirar R$ 0,00 do caixa');
  await expect(aviso(page)).toHaveText('Não deu certo. Digite o valor no teclado ao lado.');
  await tocar(page, '9', '0', '00', 'Tirar R$ 90,00 do caixa');
  await expect(motivo(page)).toHaveAccessibleDescription('Escreva o motivo, como “compra de gelo”.');
  await expect(motivo(page)).toBeFocused();
  await teclar(page, ' 2 sacos de gelo');
  loja.desvios['caixa/movimentos'] = recusa(422, 'A sangria não foi gravada: não há esse dinheiro na gaveta.');
  await tocar(page, 'Tirar R$ 90,00 do caixa');
  await expect(aviso(page)).toHaveText('Não deu certo. A sangria não foi gravada: não há esse dinheiro na gaveta.');
  await expect(motivo(page)).toHaveValue(' 2 sacos de gelo');
  loja.desvios = {};
  await tocar(page, 'Apagar o último algarismo', 'Tirar R$ 9,00 do caixa');
  await deuCerto(page, 'Sangria registrada: R$ 9,00.');
  await expect(botao(page, SANGRIA)).toBeFocused();

  await botao(page, SUPRIMENTO).press('Enter');
  await teclar(page, '2000', 'Tab', 'troco 2', 'Enter');
  await deuCerto(page, 'Suprimento registrado: R$ 20,00.');
  expect(loja.enviados).toEqual([movimento('sangria', 9000, ' 2 sacos de gelo'), movimento('sangria', 900, ' 2 sacos de gelo'), movimento('suprimento', 2000, 'troco 2')]);
  const identificadores = loja.enviados.map(([, corpo]) => (corpo as { identificador: string }).identificador);
  expect(new Set(identificadores).size, 'outro conteúdo é outro movimento').toBe(3);
});

test('uma sangria sem resposta vai de novo igual, mesmo depois de fechar a janela, e não entra duas vezes', async ({ page, loja }) => {
  await abrir(page);
  await botao(page, SANGRIA).tap();
  await tocar(page, '5', '0', '00');
  await motivo(page).fill('gás');
  loja.desvios['caixa/movimentos'] = 'entrou e caiu';
  await tocar(page, 'Tirar R$ 50,00 do caixa');
  await naoSabe(page, 'Não sabemos se a sangria de R$ 50,00 entrou.');
  await tocar(page, 'Fechar');
  await botao(page, SANGRIA).tap();
  await naoSabe(page, 'Não sabemos se a sangria de R$ 50,00 entrou.');
  await expect(janela(page).getByRole('button')).toHaveText(['Fechar', 'Tentar de novo']);
  // Refused without having entered, the same content keeps its number.
  loja.desvios['caixa/movimentos'] = recusa(409, 'O caixa está fechado, e nada foi gravado.');
  await tocar(page, 'Tentar de novo');
  await expect(aviso(page)).toHaveText('Não deu certo. O caixa está fechado, e nada foi gravado.');
  loja.desvios = {};
  await tocar(page, 'Tirar R$ 50,00 do caixa');
  await deuCerto(page, 'Sangria registrada: R$ 50,00.');
  expect(loja.enviados).toEqual(Array(3).fill(loja.enviados[0]));
  expect(loja.movimentos.size).toBe(1);

  await botao(page, SANGRIA).tap();
  await expect(motivo(page)).toHaveValue('');
  await expect(valor(page, 'Valor')).toHaveText('R$ 0,00');
});

test('fechar: a pessoa digita o que contou, vê o que vai acontecer e confirma, e só então lê a diferença e a conta', async ({ page, loja }) => {
  for (const [digitado, contado, resultado] of [['28200', 'R$ 282,00', 'Sobrou R$ 2,00'], ['27500', 'R$ 275,00', 'Faltou R$ 5,00'], [String(ESPERADO), 'R$ 280,00', 'Bateu']] as const) {
    Object.assign(loja, { caixa: ABERTO, fechados: [] });
    await abrir(page);
    await botao(page, 'Fechar caixa').press('Enter');
    await teclar(page, digitado, 'Enter');
    await expect(janela(page)).toContainText(`Você contou ${contado} na gaveta. O caixa fecha com esse valor e não abre de novo`);
    await expect(janela(page)).toContainText('3 pedidos continuam a receber, e ficam para o próximo caixa.');
    // An Enter too many does not close the register.
    await teclar(page, 'Enter');
    await expect(page.locator('body')).not.toContainText(/Sobrou|Faltou|Bateu|Deveria/);
    await teclar(page, 'Tab', 'Tab', 'Enter');
    await expect(janela(page).locator('.t-title').last()).toHaveText(resultado);
    await expect(conta(page)).toHaveText([
      'Dinheiro na gaveta ao abrirR$ 100,00', 'Dinheiro recebidoR$ 250,00', 'Dinheiro devolvido-R$ 20,00', 'SuprimentosR$ 30,00', 'Sangrias-R$ 80,00', 'Deveria ter na gavetaR$ 280,00', `Contado na gaveta${contado}`,
      'Pix recebidoR$ 1.234,50', 'Débito recebidoR$ 41,00', 'Crédito recebidoR$ 52,00', 'Pedidos que ficaram a receber3', 'Aberto por Ana Souza28/12/2026 às 08:02', 'Fechado por Davi Reis28/12/2026 às 19:30',
    ]);
    await teclar(page, 'Escape');
    await expect(botao(page, 'Abrir caixa')).toBeFocused();
    await expect(page.getByText(VAZIA)).toBeVisible();
  }
  expect(loja.enviados).toEqual([28_200, 27_500, 28_000].map((contado_centavos) => ['caixa/fechar', { caixa_id: 7, contado_centavos }]));
});

test('um fechamento sem resposta vai de novo igual, "Contar de novo" guarda o valor, e o caixa que outro fechou aparece fechado', async ({ page, loja }) => {
  await abrir(page);
  await botao(page, 'Fechar caixa').tap();
  await tocar(page, '2', '8', '1', '00', 'Continuar com R$ 281,00', 'Contar de novo', 'Apagar o último algarismo', '0', 'Continuar com R$ 281,00');
  loja.desvios['caixa/fechar'] = 'entrou e caiu';
  await tocar(page, 'Fechar caixa com R$ 281,00');
  await naoSabe(page, 'Não sabemos se o caixa fechou.');
  const soltar = segurar(loja, 'caixa/fechar');
  await tocar(page, 'Tentar de novo');
  await teclar(page, 'Escape');
  await expect(janela(page).getByText('Enviando…')).toBeVisible();
  soltar();
  await expect(janela(page)).toContainText('Sobrou R$ 1,00');
  expect(loja.enviados).toEqual(Array(2).fill(['caixa/fechar', { caixa_id: 7, contado_centavos: 28_100 }]));

  loja.caixa = { ...ABERTO, id: 8 };
  await page.reload();
  await botao(page, 'Fechar caixa').tap();
  await tocar(page, 'Continuar com R$ 0,00');
  loja.desvios['caixa/fechar'] = recusa(409, 'Este caixa já foi fechado com outro valor contado, e nada mudou.');
  loja.caixa = null;
  await tocar(page, 'Fechar caixa com R$ 0,00');
  await expect(aviso(page)).toHaveText('Não deu certo. Este caixa já foi fechado com outro valor contado, e nada mudou.');
  await tocar(page, 'Fechar');
  await expect(page.getByText(VAZIA)).toBeVisible();
});

test('o dono vê os últimos fechamentos e abre a conta inteira de um; o atendente não vê nem pede', async ({ page, loja }) => {
  const pedidas: string[] = [];
  page.on('request', (pedida) => pedidas.push(new URL(pedida.url()).pathname));
  await abrir(page);
  await expect(linhas(page)).toHaveCount(3);
  await expect(page.getByText('Últimos fechamentos')).toHaveCount(0);
  expect(pedidas).not.toContain('/api/caixas');

  await abrirComoDono(page);
  const fechamentos = page.getByRole('table', { name: 'Últimos fechamentos' }).locator('tbody tr');
  await expect(fechamentos).toHaveText(['Faltou R$ 5,00', 'Sobrou R$ 2,00', 'Bateu'].map((resultado) => `28/12/2026 às 19:30Ana SouzaDavi Reis${resultado}`));
  await fechamentos.nth(1).getByRole('button').tap();
  await expect(janela(page).getByRole('heading')).toHaveText('Fechamento de 28/12/2026 às 19:30');
  await expect(janela(page)).toContainText('Sobrou R$ 2,00');
  await expect(conta(page)).toHaveCount(13);
  await teclar(page, 'Escape');
  await expect(fechamentos.nth(1).getByRole('button')).toBeFocused();

  loja.desvios.caixa = null;
  await page.reload();
  await expect(aviso(page)).toHaveText(`Não deu certo. ${SEM_CONEXAO}`);
  await expect(botao(page, 'Abrir caixa')).toHaveCount(0); // without an answer nobody knows whether it is open
});
