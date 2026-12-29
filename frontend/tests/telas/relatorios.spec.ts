import { expect, type Locator, type Page } from '@playwright/test';
import { abrirPronta, botao, conferirTela, segurar, SEM_CONEXAO, titulo } from './cadastro';
import { emRgb } from './regras';
import { aviso, DONO, FORA_DO_AR, test as base, type Resposta } from './simulacao';

// The three days of backend/tests/test_relatorios.py, as the API answers them.
const RELATORIO = {
  resumo: { vendido_centavos: 14_550, pedidos: 5, medio_centavos: 2910, a_receber_centavos: 1700, cancelado_centavos: 3700, taxas_de_entrega_centavos: 750 },
  recebido: { recebido_centavos: 15_050, devolvido_centavos: 2200, ficou_centavos: 12_850 },
  formas: [['dinheiro', 5300, 2200, 3100], ['pix', 6100, 0, 6100], ['debito', 0, 0, 0], ['credito', 3650, 0, 3650]].map(([forma, recebido_centavos, devolvido_centavos, ficou_centavos]) => ({ forma, recebido_centavos, devolvido_centavos, ficou_centavos })),
  tipos: [['balcao', 2, 8200], ['retirada', 2, 2700], ['entrega', 1, 3650]].map(([tipo, pedidos, vendido_centavos]) => ({ tipo, pedidos, vendido_centavos })),
  horas: [[0, 1, 2100], [10, 2, 7800], [19, 1, 3650], [23, 1, 1000]].map(([hora, pedidos, vendido_centavos]) => ({ hora, pedidos, vendido_centavos })),
  produtos: [[7, 'Refrigerante', 6, 4200], [3, 'X-bacon', 3, 6600], [8, 'Suco', 2, 2000]].map(([produto_id, nome, unidades, vendido_centavos]) => ({ produto_id, nome, unidades, vendido_centavos })),
  adicionais: [{ nome: 'Bacon extra', unidades: 2, vendido_centavos: 1000 }],
  ganho: { vendido_centavos: 11_800, custo_centavos: 5000, ganho_centavos: 6800 } as object | null, sem_custo: ['Suco'],
  perdas: [{ produto_id: 41, nome: 'Bacon', unidade: 'kg', motivo: 'Veio errado', quantidade: 50 }, { produto_id: 40, nome: 'Pão', unidade: 'un', motivo: 'Mofou', quantidade: 3000 }, { produto_id: 40, nome: 'Pão', unidade: 'un', motivo: 'Veio errado', quantidade: 1000 }],
  cancelamentos: [{ dia: '2026-03-10', numero: 4, total_centavos: 1500, motivo: 'Desistiu', cancelado_por: 'Ana Souza' }, { dia: '2026-03-09', numero: 4, total_centavos: 2200, motivo: 'Veio errado', cancelado_por: 'Davi Reis' }],
};
const zerar = <Linha extends object>(linha: Linha) => Object.fromEntries(Object.entries(linha).map(([campo, valor]) => [campo, typeof valor === 'number' ? 0 : valor])) as Linha;
const VAZIO: typeof RELATORIO = { resumo: zerar(RELATORIO.resumo), recebido: zerar(RELATORIO.recebido), formas: RELATORIO.formas.map(zerar), tipos: RELATORIO.tipos.map(zerar), horas: [], produtos: [], adicionais: [], ganho: null, sem_custo: [], perdas: [], cancelamentos: [] };

/** The report that the API gives for each period, by its address, and the periods that were asked, in order. */
type Periodos = { pedidos: string[]; respostas: Record<string, Resposta | Promise<Resposta>> };
const test = base.extend<{ periodos: Periodos }>({
  periodos: [async ({ context, page, api: _ }, usar) => {
    const periodos: Periodos = { pedidos: [], respostas: {} };
    // Half past eleven at night of March 11 in Brasília. In the device it is already the 12th.
    await page.clock.setFixedTime('2026-03-12T02:30:00Z');
    await context.route((url) => url.pathname === '/api/relatorios', async (rota) => {
      const periodo = new URL(rota.request().url()).search;
      periodos.pedidos.push(periodo);
      const resposta = periodo in periodos.respostas ? await periodos.respostas[periodo] : { json: RELATORIO };
      await (resposta ? rota.fulfill(resposta) : rota.abort());
    });
    await usar(periodos);
  }, { auto: true }],
});
test.use({ timezoneId: 'Asia/Tokyo' });

const [HOJE, ONTEM, SEMANA] = ['?de=2026-03-11&ate=2026-03-11', '?de=2026-03-10&ate=2026-03-10', '?de=2026-03-05&ate=2026-03-11'];
const abrir = (page: Page, caminho = '/relatorios') => abrirPronta(page, caminho, DONO);
const periodo = (page: Page, nome: string) => page.getByRole('radiogroup', { name: 'Período' }).getByRole('radio', { name: nome, exact: true });
const linhas = (page: Page, tabela: string) => page.getByRole('table', { name: tabela, exact: true }).locator('tbody tr');
const bloco = (page: Page, nome: string) => page.locator('section', { has: page.getByRole('heading', { level: 2, name: nome, exact: true }) }).last();
const numeros = (onde: Locator) => onde.locator('dl > div');
const ver = (page: Page) => botao(page, 'Ver estas datas');

for (const width of [1366, 1024]) {
  test(`em ${width} px, o relatório cheio, as outras datas, o dia vazio e a falha cumprem as regras do design`, async ({ page, periodos }) => {
    const conferir = (verdes: string[]) => conferirTela(page, page.locator('body'), verdes);
    await page.setViewportSize({ width, height: 768 });
    await abrir(page, '/relatorios?periodo=7-dias');
    await conferir([]);
    if (width === 1366) {
      // The picture has the whole report, and not only the part above the fold.
      await page.setViewportSize({ width, height: await page.getByRole('main').locator('.overflow-y-auto').first().evaluate((el) => el.scrollHeight) });
      await page.screenshot({ path: '../docs/telas/relatorios.png', animations: 'disabled' });
      await page.setViewportSize({ width, height: 768 });
    }

    // The biggest year, an endless name and an endless reason still fit in their places.
    const [enorme, maior] = [123_456_789_012, { ...RELATORIO.produtos[0]!, nome: 'X'.repeat(120), vendido_centavos: 123_456_789_012 }];
    periodos.respostas[ONTEM] = { json: { ...RELATORIO, resumo: { ...RELATORIO.resumo, vendido_centavos: enorme }, ganho: { vendido_centavos: enorme, custo_centavos: enorme, ganho_centavos: -enorme }, produtos: [maior], sem_custo: [maior.nome], perdas: [{ ...RELATORIO.perdas[0], motivo: 'M'.repeat(200) }], cancelamentos: [{ ...RELATORIO.cancelamentos[0], motivo: 'M'.repeat(200) }] } };
    await periodo(page, 'Ontem').click();
    await expect(numeros(bloco(page, 'Resumo')).first()).toHaveText('VendidoR$ 1.234.567.890,12');
    await conferir([]);
    expect(await page.locator('dl > div, table').evaluateAll((pecas) => pecas.filter((el) => el.scrollWidth > el.clientWidth || el.getBoundingClientRect().right > el.closest('section section')!.getBoundingClientRect().right).length)).toBe(0);

    await periodo(page, 'Outras datas').click();
    await page.getByLabel('De', { exact: true }).fill('');
    await ver(page).click();
    await expect(aviso(page)).toHaveText('Escolha a data.');
    await conferir(['Ver estas datas']);
    periodos.respostas[HOJE] = { json: VAZIO };
    await periodo(page, 'Hoje').click();
    await expect(page.getByText('Nenhuma venda neste período.')).toBeVisible();
    await conferir([]);
    periodos.respostas[SEMANA] = FORA_DO_AR;
    await periodo(page, '7 dias').click();
    await expect(aviso(page)).toBeVisible();
    await conferir([]);
  });
}

test('cada bloco mostra as contas que a API fez, com o dinheiro e as quantidades escritos por extenso', async ({ page }) => {
  await abrir(page);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Resumo', 'Como pagaram', 'Produtos que saíram', 'Adicionais que saíram', 'Por tipo de pedido', 'Por hora do dia', 'Quanto ganhou', 'Perdas do estoque', 'Pedidos cancelados']);
  await expect(numeros(bloco(page, 'Resumo'))).toHaveText(['VendidoR$ 145,50', 'Taxas de entrega, já no vendidoR$ 7,50', 'Pedidos5', 'Valor médio por pedidoR$ 29,10', 'Falta receberR$ 17,00', 'CanceladoR$ 37,00']);
  await expect(linhas(page, 'Como pagaram')).toHaveText(['DinheiroR$ 53,00R$ 22,00R$ 31,00', 'PixR$ 61,00R$ 0,00R$ 61,00', 'DébitoR$ 0,00R$ 0,00R$ 0,00', 'CréditoR$ 36,50R$ 0,00R$ 36,50', 'TotalR$ 150,50R$ 22,00R$ 128,50']);
  await expect(bloco(page, 'Como pagaram').getByRole('paragraph')).toHaveText('O vendido e o cancelado contam no dia em que o pedido entrou. O dinheiro conta no dia em que foi recebido ou devolvido. Por isso os números podem ser diferentes.');
  await expect(linhas(page, 'Adicionais que saíram')).toHaveText(['Bacon extra2 unR$ 10,00']);
  await expect(bloco(page, 'Adicionais que saíram').getByRole('paragraph')).toHaveText('O valor dos adicionais está só aqui. Os produtos, os adicionais e as taxas de entrega somam o vendido.');
  await expect(linhas(page, 'Por tipo de pedido')).toHaveText(['Balcão2R$ 82,00', 'Retirada2R$ 27,00', 'Entrega1R$ 36,50']);
  await expect(linhas(page, 'Por hora do dia')).toHaveText(['0h às 1h1R$ 21,00', '10h às 11h2R$ 78,00', '19h às 20h1R$ 36,50', '23h às 0h1R$ 10,00']);
  // The bar of the busiest hour is full, and the others are in proportion.
  expect(await page.locator('progress').evaluateAll((barras) => barras.map((barra) => (barra as HTMLProgressElement).position))).toEqual([0.5, 1, 0.5, 0.5]);
  await expect(numeros(bloco(page, 'Quanto ganhou'))).toHaveText(['Vendas com custo no cadastroR$ 118,00', 'Custo dessas vendasR$ 50,00', 'GanhouR$ 68,00']);
  await expect(bloco(page, 'Quanto ganhou')).toContainText('A taxa de entrega fica fora, porque costuma ir para quem entrega. Salário, aluguel e outras contas da loja também não entram. O adicional não tem custo no cadastro: o valor dele entra inteiro no ganho.');
  await expect(linhas(page, 'Perdas do estoque')).toHaveText(['BaconVeio errado0,050 kg', 'PãoMofou3 un', 'PãoVeio errado1 un']);
  await expect(linhas(page, 'Pedidos cancelados')).toHaveText(['Pedido 4 de 10/03/2026DesistiuAna SouzaR$ 15,00', 'Pedido 4 de 09/03/2026Veio erradoDavi ReisR$ 22,00']);
  // Nothing opens here, so no row is a button or answers to a touch.
  await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);
  await linhas(page, 'Pedidos cancelados').first().hover();
  await page.mouse.down();
  await expect(linhas(page, 'Pedidos cancelados').first()).toHaveCSS('background-color', emRgb('#ffffff'));
  await expect(linhas(page, 'Produtos que saíram')).toHaveText(['Refrigerante6 unR$ 42,00', 'X-bacon3 unR$ 66,00', 'Suco2 unR$ 20,00']);
  await page.getByRole('radio', { name: 'Maior quantidade' }).press('ArrowRight');
  await expect(linhas(page, 'Produtos que saíram')).toHaveText(['X-bacon3 unR$ 66,00', 'Refrigerante6 unR$ 42,00', 'Suco2 unR$ 20,00']);
});

test('a venda feita sem custo fica fora do ganho, e a tela diz de quantos produtos e quais, tenham eles custo hoje ou não', async ({ page, periodos }) => {
  const frase = bloco(page, 'Quanto ganhou').getByRole('status');
  await abrir(page);
  await expect(frase).toHaveText('Atenção. As vendas de 1 produto feitas sem custo no cadastro ficaram fora desta conta: Suco. O custo cadastrado em Produtos vale para as vendas seguintes.');
  periodos.respostas[ONTEM] = { json: { ...RELATORIO, ganho: null, sem_custo: ['Suco', 'Água', 'X-tudo'] } };
  await periodo(page, 'Ontem').click();
  await expect(frase).toContainText('As vendas de 3 produtos feitas sem custo no cadastro ficaram fora desta conta: Suco, Água e X-tudo.');
  // Nobody knows how much was earned, which is not the same as zero.
  await expect(bloco(page, 'Quanto ganhou')).toContainText('Nenhum produto vendido neste período tinha custo no cadastro na hora da venda.');
  await expect(numeros(bloco(page, 'Quanto ganhou'))).toHaveCount(0);
  periodos.respostas[SEMANA] = { json: { ...RELATORIO, sem_custo: [] } };
  await periodo(page, '7 dias').click();
  await expect(numeros(bloco(page, 'Quanto ganhou'))).toHaveCount(3);
  await expect(frase).toHaveText('');
});

test('cada período é o dos dias de Brasília, fica no endereço e volta com o botão de voltar', async ({ page, periodos }) => {
  await abrir(page);
  await expect(periodo(page, 'Hoje')).toBeChecked();
  await expect(page.getByText('Dia 11/03/2026')).toBeVisible();
  // A touch on the period that is already open asks for its numbers again.
  periodos.pedidos.length = 0;
  await periodo(page, 'Hoje').click();
  await expect.poll(() => periodos.pedidos.at(-1)).toBe(HOJE);
  for (const [nome, pedido, dias] of [['Ontem', ONTEM, 'Dia 10/03/2026'], ['7 dias', SEMANA, 'De 05/03/2026 a 11/03/2026'], ['Este mês', '?de=2026-03-01&ate=2026-03-11', 'De 01/03/2026 a 11/03/2026']] as const) {
    await page.keyboard.press('ArrowRight');
    await expect(periodo(page, nome)).toBeFocused();
    await expect(page.getByText(dias, { exact: true })).toBeVisible();
    await expect.poll(() => periodos.pedidos.at(-1)).toBe(pedido);
  }
  await page.reload();
  await expect(periodo(page, 'Este mês')).toBeChecked();
  await page.goBack();
  await expect(periodo(page, '7 dias')).toBeChecked();
  // On the first day of the month, today and this month are the same day, and the choice of the person stays.
  await page.clock.setFixedTime('2026-03-01T12:00:00Z');
  await periodo(page, 'Este mês').click();
  await expect(page.getByText('Dia 01/03/2026')).toBeVisible();
  await expect(periodo(page, 'Este mês')).toBeChecked();
  await expect.poll(() => periodos.pedidos.at(-1)).toBe('?de=2026-03-01&ate=2026-03-01');
  await periodo(page, '7 dias').click();
  await expect.poll(() => periodos.pedidos.at(-1)).toBe('?de=2026-02-23&ate=2026-03-01');
  // An address that someone wrote by hand, with a word that is not a period, opens today.
  await abrir(page, '/relatorios?periodo=constructor');
  await expect(periodo(page, 'Hoje')).toBeChecked();
});

test('as outras datas começam nas que estão na tela, e as erradas são ditas embaixo do campo sem chamar a API', async ({ page, periodos }) => {
  await abrir(page, '/relatorios?periodo=7-dias');
  expect([...new Set(periodos.pedidos.splice(0))]).toEqual([SEMANA]);
  await periodo(page, 'Outras datas').click();
  const [de, ate] = [page.getByLabel('De', { exact: true }), page.getByLabel('Até', { exact: true })];
  await expect(de).toHaveValue('2026-03-05');
  await expect(ate).toHaveValue('2026-03-11');
  await expect(page).toHaveURL(`/relatorios${SEMANA}`);
  for (const [inicio, fim, campo, frase] of [['', '2026-02-28', de, 'Escolha a data.'], ['2026-02-28', '', ate, 'Escolha a data.'], ['2026-02-28', '2026-02-27', ate, 'A data final vem antes da inicial.'], ['2025-01-01', '2026-01-02', ate, 'Escolha até 366 dias de cada vez.']] as const) {
    await de.fill(inicio);
    await ate.fill(fim);
    await ver(page).click();
    await expect(campo).toHaveAccessibleDescription(frase);
    await expect(aviso(page)).toHaveCount(1);
  }
  expect(periodos.pedidos).toEqual([]);
  await de.fill('2024-01-01');
  await ate.fill('2024-12-31');
  await ver(page).press('Enter');
  await expect(page).toHaveURL('/relatorios?de=2024-01-01&ate=2024-12-31');
  await expect(page.getByText('De 01/01/2024 a 31/12/2024')).toBeVisible();
  await expect(ver(page)).toBeFocused();
  await expect(aviso(page)).toHaveCount(0);
  expect([...new Set(periodos.pedidos)]).toEqual(['?de=2024-01-01&ate=2024-12-31']);
  // Going back takes the fields too to the dates of before.
  await page.goBack();
  await expect(de).toHaveValue('2026-03-05');
  await expect(ate).toHaveValue('2026-03-11');
});

test('dia sem venda diz isso, sem parecer erro, e ainda mostra o dinheiro que entrou e o que se perdeu', async ({ page, periodos }) => {
  periodos.respostas[HOJE] = { json: VAZIO };
  await abrir(page);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Resumo', 'Como pagaram', 'Perdas do estoque', 'Pedidos cancelados']);
  await expect(bloco(page, 'Resumo')).toHaveText('ResumoNenhuma venda neste período. Escolha outro período para ver os números.');
  for (const frase of ['Nenhum dinheiro entrou nem saiu neste período.', 'Nenhuma perda lançada neste período.', 'Nenhum pedido cancelado neste período.']) await expect(page.getByText(frase)).toBeVisible();
  await expect(aviso(page)).toHaveCount(0);
  // The only order of the day was cancelled, and so was a paid one of the day before: nothing was sold, and the money went out.
  const devolvido = { recebido_centavos: 0, devolvido_centavos: 2200, ficou_centavos: -2200 };
  periodos.respostas[ONTEM] = { json: { ...VAZIO, resumo: { ...VAZIO.resumo, cancelado_centavos: 3700 }, recebido: devolvido, formas: [{ forma: 'dinheiro', ...devolvido }, ...VAZIO.formas.slice(1)], perdas: [{ ...RELATORIO.perdas[0]!, motivo: '' }] } };
  await periodo(page, 'Ontem').click();
  await expect(linhas(page, 'Como pagaram').first()).toHaveText('DinheiroR$ 0,00R$ 22,00-R$ 22,00');
  await expect(bloco(page, 'Resumo')).toHaveText('ResumoNenhuma venda neste período. Escolha outro período para ver os números.CanceladoR$ 37,00');
  await expect(linhas(page, 'Perdas do estoque')).toHaveText(['BaconSem motivo0,050 kg']);
});

test('enquanto o novo período não chega a tela não mostra os números do anterior, e a falha deixa tentar de novo ou escolher outro', async ({ page, periodos }) => {
  const responder = segurar(periodos.respostas, ONTEM);
  await abrir(page);
  await periodo(page, 'Ontem').click();
  await expect(page.getByText('Carregando…')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(0);

  periodos.respostas[SEMANA] = null;
  await periodo(page, '7 dias').click();
  await expect(aviso(page)).toHaveText(`Não deu certo. ${SEM_CONEXAO}`);
  // The answer that comes late is of a period that nobody is looking at.
  responder({ json: VAZIO });
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('Nenhuma venda')).toHaveCount(0);
  // Nor does the failure stay over another period, which is still on its way.
  segurar(periodos.respostas, '?de=2026-03-01&ate=2026-03-11');
  await periodo(page, 'Este mês').click();
  await expect(page.getByText('Carregando…')).toBeVisible();
  await expect(aviso(page)).toHaveCount(0);
  await periodo(page, '7 dias').click();
  await expect(aviso(page)).toBeVisible();
  periodos.respostas[SEMANA] = { json: RELATORIO };
  await botao(page, 'Tentar de novo').click();
  await expect(numeros(bloco(page, 'Resumo'))).toHaveCount(6);
  await expect(aviso(page)).toHaveCount(0);
  await expect(titulo(page)).toBeFocused();
});
