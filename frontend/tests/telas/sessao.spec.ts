import { expect } from '@playwright/test';
import { abrirTela } from './regras';
import { abrirComSessao, aviso, chamar, email, entrar, EU, FORA_DO_AR, guardada, guardar, INCORRETOS, recusa, sair, SESSAO, TERMINOU, test, VENCIDA } from './simulacao';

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
  await page.waitForLoadState('networkidle');
  await expect(sair(page)).toBeVisible();
  expect(await guardada(page)).toEqual(SESSAO);
  // Erasing the data of the site in one tab is leaving in all of them.
  await outra.evaluate(() => localStorage.clear());
  await expect(email(page)).toBeVisible();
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
