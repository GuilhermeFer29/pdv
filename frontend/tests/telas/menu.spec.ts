import { expect, type Page } from '@playwright/test';
import { abrirTela, conferirRegrasDoDesign } from './regras';
import { abrirComSessao, aviso, chamar, DONO, entrar, EU, sair, SESSAO, test, VENCIDA } from './simulacao';

const titulo = (page: Page) => page.getByRole('heading', { level: 1 });
const menu = (page: Page) => page.getByRole('navigation', { name: 'Principal' });
const voltar = (page: Page) => page.getByRole('button', { name: 'Voltar para o começo' });

test.beforeEach(({ api }) => {
  for (const lista of ['/api/categorias', '/api/produtos', '/api/estoque/saldos']) api.respostas[lista] = { json: [] };
});

for (const width of [1366, 1024]) {
  test(`em ${width} px, o menu fica à esquerda, a tela ocupa o resto, e as telas sem dados cumprem as regras do design`, async ({ page }) => {
    await page.setViewportSize({ width, height: 768 });
    const verdes = { '/': [], '/produtos': [], '/nada': ['Voltar para o começo'] };
    for (const [caminho, botoes] of Object.entries(verdes)) {
      await abrirComSessao(page, caminho);
      const [doMenu, daTela] = [(await menu(page).boundingBox())!, (await page.getByRole('main').boundingBox())!];
      expect([doMenu.x, doMenu.height, daTela.x, daTela.x + daTela.width, daTela.height], caminho).toEqual([0, 768, doMenu.width, width, 768]);
      await conferirRegrasDoDesign(page);
      await expect(page.locator('.bg-primary'), caminho).toHaveText(botoes);
    }
  });
}

test('depois de entrar, cada perfil vê no menu só as telas que usa e começa na primeira, com o foco no título', async ({ page, api }) => {
  for (const [perfil, telas, primeira] of [['dono', ['Produtos'], 'Produtos'], ['atendente', [], 'Olá, Davi Reis'], ['cozinha', [], 'Olá, Davi Reis']] as const) {
    api.respostas['/api/entrar'] = { json: { ...DONO, perfil } };
    await abrirTela(page, '/');
    await entrar(page);
    await expect(titulo(page)).toHaveText(primeira);
    await expect(titulo(page), perfil).toBeFocused();
    await expect(menu(page).getByRole('link'), perfil).toHaveText([...telas]);
    await sair(page).click();
  }
});

test('quem abre a tela que o seu perfil não usa lê que ela é do dono, e a API não é chamada', async ({ page, api }) => {
  for (const perfil of ['atendente', 'cozinha']) {
    api.respostas['/api/eu'] = { json: { ...EU, perfil } };
    await abrirComSessao(page, '/produtos', { ...SESSAO, perfil });
    await expect(titulo(page)).toHaveText('Esta tela é do dono');
    await expect(titulo(page)).toBeFocused();
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('button')).toHaveText(['Sair']);
  }
  expect(api.pedidos.map((pedido) => new URL(pedido.url()).pathname).filter((caminho) => caminho !== '/api/eu')).toEqual([]);
  // Whoever stops being the owner loses the screen as soon as the check of the session says so.
  await abrirComSessao(page, '/produtos', DONO);
  await expect(titulo(page)).toHaveText('Esta tela é do dono');
});

test('um endereço que não existe diz isso e leva de volta, e a cada troca de tela o foco vai para o título', async ({ page }) => {
  await abrirComSessao(page, '/nada', DONO);
  await expect(titulo(page)).toHaveText('Este endereço não existe');
  await expect(titulo(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(voltar(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/produtos');
  await expect(titulo(page)).toHaveText('Produtos');
  await expect(titulo(page)).toBeFocused();
  await page.goBack();
  await expect(titulo(page)).toHaveText('Este endereço não existe');
  await menu(page).getByRole('link', { name: 'Produtos' }).click();
  await expect(menu(page).getByRole('link', { name: 'Produtos' })).toHaveAttribute('aria-current', 'page');
  await expect(titulo(page)).toBeFocused();
});

test('quem sai pelo botão começa na primeira tela ao entrar de novo, e quem teve a sessão vencida volta para onde estava', async ({ page, api }) => {
  api.respostas['/api/entrar'] = { json: DONO };
  await abrirComSessao(page, '/nada', DONO);
  api.respostas['/api/clientes'] = VENCIDA;
  await chamar(page, '/clientes');
  await expect(aviso(page)).toBeVisible();
  await entrar(page);
  await expect(page).toHaveURL('/nada');
  await sair(page).click();
  await expect(page).toHaveURL('/entrar');
  await entrar(page);
  await expect(page).toHaveURL('/produtos');
});
