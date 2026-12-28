import { expect, type Page } from '@playwright/test';
import { abrirTela } from './regras';
import { abrirComSessao, aviso, chamar, email, entrar, EU, FORA_DO_AR, guardada, guardar, INCORRETOS, recusa, sair, SESSAO, TERMINOU, test, VENCIDA } from './simulacao';

const BIA = { ...SESSAO, nome: 'Bia Lima', token: 'outra.sessao.assinatura' };
/** Waits until the page has dealt with every answer already given: this call goes out after them and comes back after them. */
const assentar = (page: Page) => page.evaluate(async () => { await fetch('/api/eu'); });

test.beforeEach(({ api }) => { api.respostas['/api/eu'] = { json: EU }; });

test('depois de entrar a pessoa volta para onde queria ir, mas nunca para outro site', async ({ page, baseURL }) => {
  await abrirTela(page, '/fila?dia=hoje&nome=a%26b#pedido-3');
  await expect(page).toHaveURL(/\/entrar\?/);
  await page.reload();
  await entrar(page);
  await expect(page).toHaveURL('/fila?dia=hoje&nome=a%26b#pedido-3');
  // The last two are this screen itself, which must not send the person around in circles, and an address nobody can read.
  for (const voltar of ['https://outro.site/', '//outro.site', '/\\outro.site', '/\t/outro.site', '/.//outro.site', 'javascript:alert(1)', '/entrar?voltar=/entrar', 'http://']) {
    await page.goto(`/entrar?voltar=${encodeURIComponent(voltar)}`);
    await expect(sair(page), voltar).toBeVisible();
    expect(page.url(), voltar).toBe(`${baseURL}/`);
  }
});

test('quem perde a sessão, ao abrir ou no meio do uso, vê por quê e volta para onde estava', async ({ page, api }) => {
  api.respostas['/api/produtos'] = VENCIDA;
  for (const aoAbrir of [false, true]) {
    await abrirComSessao(page, '/estoque');
    if (aoAbrir) api.respostas['/api/eu'] = VENCIDA;
    await (aoAbrir ? page.reload() : chamar(page, '/produtos'));
    await expect(aviso(page)).toHaveText(TERMINOU);
    expect(await guardada(page)).toBeNull();
    await entrar(page);
    await expect(page).toHaveURL('/estoque');
  }
});

test('ao recarregar, a tela abre na hora e a conferência traz o nome novo, menos para quem saiu antes da resposta', async ({ page, api }) => {
  await abrirComSessao(page);
  for (const saiu of [false, true]) {
    const responder = api.segurar('/api/eu');
    await page.reload();
    await expect(page.getByText(saiu ? 'Ana Lima' : EU.nome)).toBeVisible();
    expect(await api.pedidos.at(-1)?.headerValue('authorization')).toBe(`Bearer ${SESSAO.token}`);
    if (saiu) await sair(page).click();
    responder({ json: { ...EU, nome: 'Ana Lima' } });
    await page.waitForLoadState('networkidle');
    await expect(saiu ? email(page) : page.getByText('Ana Lima')).toBeVisible();
    expect(await guardada(page)).toEqual(saiu ? null : { ...SESSAO, nome: 'Ana Lima' });
  }
});

test('sem conexão ao abrir, ou com a API fora do ar, a sessão continua', async ({ page, api }) => {
  await abrirComSessao(page);
  for (const resposta of [null, FORA_DO_AR, recusa(500, 'Erro')]) {
    api.respostas['/api/eu'] = resposta;
    await page.reload({ waitUntil: 'networkidle' });
    await expect(sair(page)).toBeVisible();
    expect(await guardada(page)).toEqual(SESSAO);
  }
});

test('sair numa aba tira a outra do sistema, e entrar numa põe a outra de volta', async ({ page, context, api }) => {
  await abrirComSessao(page);
  const outra = await context.newPage();
  await abrirTela(outra, '/fila');
  await sair(page).click();
  await expect(email(outra)).toBeVisible();
  await entrar(page);
  await expect(sair(outra)).toBeVisible();
  await expect(outra).toHaveURL('/fila');
  // A wrong password on its way in one tab, while the other enters, does not end the session of the other.
  await sair(page).click();
  const responder = api.segurar('/api/entrar');
  await entrar(page);
  await guardar(outra, JSON.stringify(SESSAO));
  await expect(sair(page)).toBeVisible();
  responder(INCORRETOS);
  await assentar(page);
  await expect(sair(page)).toBeVisible();
  expect(await guardada(page)).toEqual(SESSAO);
  // Erasing the data of the site in one tab is leaving in all of them.
  await outra.evaluate(() => localStorage.clear());
  await expect(email(page)).toBeVisible();
});

test('a resposta de um formulário que já saiu da tela não põe de volta quem saiu', async ({ page, context, api }) => {
  await abrirTela(page, '/entrar');
  const outra = await context.newPage();
  await abrirTela(outra, '/entrar');
  const responder = api.segurar('/api/entrar');
  await entrar(page);
  await expect.poll(() => api.pedidos.length).toBe(1);
  api.respostas['/api/entrar'] = { json: BIA };
  await entrar(outra);
  await expect(page.getByText(BIA.nome)).toBeVisible();
  await sair(page).click();
  await expect(email(page)).toBeVisible();
  responder({ json: SESSAO });
  await assentar(page);
  expect(await guardada(page)).toBeNull();
  await expect(email(page)).toBeVisible();
});

test('outra aba que sai enquanto esta envia não faz perder a entrada', async ({ page, context, api }) => {
  // A tab that is in would bring this one in too, so the other only erases what is stored, as "Sair" does. An old value makes it a change that this tab hears.
  await abrirTela(page, '/entrar');
  await guardar(page, 'versão antiga');
  const outra = await context.newPage();
  await abrirTela(outra, '/entrar');
  const responder = api.segurar('/api/entrar');
  await entrar(page);
  await page.evaluate(() => { Object.assign(window, { soube: new Promise<void>((resolve) => window.addEventListener('storage', () => resolve(), { once: true })) }); });
  await outra.evaluate(() => localStorage.removeItem('pdv-sessao'));
  await page.evaluate('soube');
  responder({ json: SESSAO });
  await expect(sair(page)).toBeVisible();
  expect(await guardada(page)).toEqual(SESSAO);
});

test('um 401 atrasado, da sessão de quem já saiu, não tira quem entrou depois', async ({ page, api }) => {
  await abrirComSessao(page);
  const responder = api.segurar('/api/produtos');
  const chamada = chamar(page, '/produtos');
  await expect.poll(() => api.pedidos.at(-1)?.url()).toMatch(/produtos$/);
  await sair(page).click();
  api.respostas['/api/entrar'] = { json: BIA };
  await entrar(page);
  await expect(page.getByText(BIA.nome)).toBeVisible();
  responder(VENCIDA);
  await chamada;
  expect(await guardada(page)).toEqual(BIA);
  await expect(page.getByText(BIA.nome)).toBeVisible();
});

test('o que está guardado e não é uma sessão conta como nenhuma, sem derrubar a página', async ({ page, api }) => {
  const erros: Error[] = [];
  page.on('pageerror', (erro) => erros.push(erro));
  await abrirTela(page, '/entrar');
  for (const valor of ['não é json', 'null', '[]', '"texto"', JSON.stringify(EU), JSON.stringify({ ...SESSAO, nome: undefined }), JSON.stringify({ ...SESSAO, token: 7 }), JSON.stringify({ ...SESSAO, token: 'maçã→' })]) {
    await guardar(page, valor);
    await page.goto('/');
    await expect(email(page), valor).toBeVisible();
  }
  expect([erros, api.pedidos]).toEqual([[], []]);
});
