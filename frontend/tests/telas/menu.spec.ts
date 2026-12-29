import { expect, type Page } from '@playwright/test';
import { abrirTela, conferirRegrasDoDesign } from './regras';
import { abrirComSessao, aviso, chamar, DONO, entrar, EU, sair, SESSAO, test, VENCIDA } from './simulacao';

const titulo = (page: Page) => page.getByRole('heading', { level: 1 });
const menu = (page: Page) => page.getByRole('navigation', { name: 'Principal' });
const abriu = async (page: Page, nome: string) => {
  await expect(titulo(page)).toHaveText(nome);
  await expect(titulo(page), nome).toBeFocused();
};

test.beforeEach(({ api }) => ['/api/categorias', '/api/produtos', '/api/estoque/saldos', '/api/clientes', '/api/fila'].forEach((lista) => { api.respostas[lista] = { json: [] }; }));

for (const width of [1366, 1024]) {
  test(`em ${width} px, o menu fica à esquerda, a tela ocupa o resto, e as telas sem dados cumprem as regras do design`, async ({ page }) => {
    await page.setViewportSize({ width, height: 768 });
    for (const [caminho, verdes] of [['/', []], ['/produtos', []], ['/nada', ['Voltar para o começo']]] as const) {
      await abrirComSessao(page, caminho);
      const [doMenu, daTela] = [(await menu(page).boundingBox())!, (await page.getByRole('main').boundingBox())!];
      expect([doMenu.x, doMenu.height, daTela.x, daTela.x + daTela.width, daTela.height], caminho).toEqual([0, 768, doMenu.width, width, 768]);
      await conferirRegrasDoDesign(page);
      await expect(page.locator('.bg-primary'), caminho).toHaveText([...verdes]);
    }
  });
}

test('depois de entrar, cada perfil vê no menu só as telas que usa e começa na primeira, com o foco no título', async ({ page, api }) => {
  for (const [perfil, telas, primeira] of [['dono', ['Venda', 'Fila', 'Estoque', 'Clientes', 'Caixa', 'Cozinha', 'Produtos', 'Loja', 'Relatórios'], 'Venda'], ['atendente', ['Venda', 'Fila', 'Estoque', 'Clientes', 'Caixa', 'Cozinha'], 'Venda'], ['cozinha', [], 'Cozinha'], ['novo', [], 'Olá, Davi Reis']] as const) {
    api.respostas['/api/entrar'] = { json: { ...DONO, perfil } };
    await abrirTela(page, '/');
    await entrar(page);
    await abriu(page, primeira);
    await expect(menu(page).getByRole('link'), perfil).toHaveText([...telas]);
    await sair(page).click();
  }
});

test('quem abre a tela que o seu perfil não usa lê que ela é do dono, e a API não é chamada', async ({ page, api }) => {
  test.slow(); // each case opens the site twice
  for (const [perfil, caminho, frase] of [['atendente', '/produtos', 'Esta tela é do dono'], ['atendente', '/loja', 'Esta tela é do dono'], ['atendente', '/relatorios', 'Esta tela é do dono'], ['cozinha', '/relatorios', 'Esta tela é do dono'], ['cozinha', '/venda', 'Esta tela é do dono e do atendente'], ['cozinha', '/fila', 'Esta tela é do dono e do atendente'], ['cozinha', '/clientes', 'Esta tela é do dono e do atendente'], ['cozinha', '/estoque', 'Esta tela é do dono e do atendente'], ['cozinha', '/caixa', 'Esta tela é do dono e do atendente']] as const) {
    api.respostas['/api/eu'] = { json: { ...EU, perfil } };
    await abrirComSessao(page, caminho, { ...SESSAO, perfil });
    await abriu(page, frase);
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('button')).toHaveText(['Sair']);
    await sair(page).click();
  }
  expect(api.pedidos.map((pedido) => new URL(pedido.url()).pathname).filter((caminho) => caminho !== '/api/eu')).toEqual([]);
  // Whoever stops being the owner loses the screen as soon as the check of the session says so.
  await abrirComSessao(page, '/produtos', DONO);
  await expect(titulo(page)).toHaveText('Esta tela é do dono');
});

test('um endereço que não existe diz isso e leva de volta, e a cada troca de tela o foco vai para o título', async ({ page }) => {
  await abrirComSessao(page, '/nada', DONO);
  await abriu(page, 'Este endereço não existe');
  await page.keyboard.press('Tab');
  await page.locator(':focus', { hasText: 'Voltar para o começo' }).press('Enter');
  await abriu(page, 'Venda');
  await page.goBack();
  await abriu(page, 'Este endereço não existe');
});

test('quem sai pelo botão começa na primeira tela ao entrar de novo, e quem teve a sessão vencida volta para onde estava, em todas as abas', async ({ page, context, api }) => {
  api.respostas['/api/entrar'] = { json: DONO };
  await abrirComSessao(page, '/nada', DONO);
  const outra = await context.newPage();
  await abrirTela(outra, '/nada');
  api.respostas['/api/clientes'] = VENCIDA;
  await chamar(page, '/clientes');
  await expect(aviso(page)).toBeVisible();
  await expect(outra).toHaveURL('/entrar?voltar=/nada');
  api.respostas['/api/clientes'] = { json: [] }; // back to normal: the screens below may ask for it
  await entrar(page);
  for (const aba of [page, outra]) await expect(aba).toHaveURL('/nada');
  await sair(page).click();
  for (const aba of [page, outra]) await expect(aba).toHaveURL('/entrar');
  await entrar(outra);
  for (const aba of [page, outra]) await expect(aba).toHaveURL('/venda');
});
