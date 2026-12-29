import { readFileSync } from 'node:fs';
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { abrirPronta, botao, campo, conferirTela, janela, SEM_CONEXAO, simularLista } from './cadastro';
import { abrirTela, conferirRegrasDoDesign } from './regras';
import { aviso, chamar, DONO, email, guardada, recusa, sair, senha, SESSAO, VENCIDA } from './simulacao';
import { NA_FILA, pedir, test } from './venda';

const FAIXA = 'Demonstração, com dados inventados. Não escreva dados de pessoas de verdade.';
const FRASE = 'Nada foi gravado: na demonstração ninguém muda os dados da loja, as pessoas nem as senhas. No sistema de verdade, o dono pode.';
const VER_COMO = ['Ver como dono', 'Ver como atendente', 'Ver como cozinha'];
const TERESA = { ...DONO, nome: 'Teresa Ingazeiro', loja: 'Lanchonete Modelo' };
const RELATORIO = JSON.parse(readFileSync('tests/telas/demonstracao.json', 'utf8')) as unknown; // the month of backend/tests/test_demonstracao.py, which checks that it is still this one
/** What the API of the demonstration answers in the place of the empty file of the site. */
const ligar = (context: BrowserContext) => context.route('/demonstracao.js', (rota) => rota.fulfill({ contentType: 'text/javascript', body: "document.documentElement.dataset.demonstracao = 'sim';" }));
const faixa = (page: Page) => page.getByRole('note');
const entradas = (page: Page) => page.getByRole('main').getByRole('button');

test('numa loja comum não há faixa nem entrada sem senha, e a tela não pergunta nada à API', async ({ page, api }) => {
  await abrirTela(page, '/');
  await expect(email(page)).toBeVisible();
  await expect(entradas(page)).toHaveText(['Entrar']);
  await expect(faixa(page)).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  expect(api.pedidos).toEqual([]);
});

test('com um toque o visitante entra em cada perfil, sem ver nem escrever senha nenhuma, e a recusa aparece por extenso', async ({ page, context, api, loja: _ }) => {
  await ligar(context);
  for (const [i, [perfil, primeira]] of ([['dono', 'Venda'], ['atendente', 'Venda'], ['cozinha', 'Cozinha']] as const).entries()) {
    const responder = api.segurar('/api/demonstracao/entrar');
    await abrirTela(page, '/');
    await expect(entradas(page)).toHaveText(VER_COMO);
    await expect(senha(page).or(email(page))).toHaveCount(0);
    await conferirTela(page, page.locator('body'), []);
    if (!i) await page.screenshot({ path: '../docs/telas/demonstracao-entrar.png', animations: 'disabled' });
    await entradas(page).nth(i).dblclick();
    await expect(entradas(page).nth(i)).toHaveText('Entrando…');
    const nova = { ...SESSAO, nome: `${perfil} de exemplo`, perfil };
    responder({ json: nova });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(primeira);
    await expect(faixa(page)).toHaveText(FAIXA);
    expect(await guardada(page)).toEqual(nova);
    expect(api.pedidos.filter((pedido) => pedido.url().endsWith('/entrar')).splice(i).map((pedido) => pedido.postDataJSON() as unknown)).toEqual([{ perfil }]);
    await sair(page).click();
  }
  for (const [resposta, frase] of [[recusa(429, 'Muita gente entrou agora. Espere 10 segundos e toque de novo.'), 'Muita gente entrou agora. Espere 10 segundos e toque de novo.'], [null, SEM_CONEXAO]] as const) {
    api.respostas['/api/demonstracao/entrar'] = resposta;
    await botao(page, 'Ver como dono').click();
    await expect(aviso(page)).toHaveText(frase);
    await expect(entradas(page)).toHaveText(VER_COMO);
    await conferirRegrasDoDesign(page);
  }
});

for (const width of [1366, 1024]) {
  test(`em ${width} px, a faixa está em todas as telas sem cobrir nada, e o Receber continua à vista`, async ({ page, context, api, balcao }) => {
    test.slow(); // each screen opens the site twice
    balcao.fila = NA_FILA.map((pedido) => ({ ...pedido, itens: [{ nome: 'X-bacon', unidades: 1, remocoes: ['sem cebola'], adicionais: [], observacao: '' }] }));
    await ligar(context);
    await page.setViewportSize({ width, height: 768 });
    for (const lista of ['clientes', 'estoque/saldos', 'usuarios', 'caixas']) api.respostas[`/api/${lista}`] = { json: [] };
    Object.assign(api.respostas, { '/api/loja': { json: { nome: 'Lanchonete Modelo', minutos_atraso: 15 } }, '/api/loja/backup': { json: null }, '/api/relatorios': { json: RELATORIO } });
    const conferirEspaco = async (caminho: string) => {
      await expect(faixa(page), caminho).toHaveText(FAIXA);
      const [acima, tela] = [(await faixa(page).boundingBox())!, (await page.locator('#raiz > :last-child').boundingBox())!];
      expect([acima.x, acima.y, acima.width, tela.y, tela.y + tela.height], caminho).toEqual([0, 0, width, acima.height, 768]);
      expect(acima.height, 'uma linha só').toBeLessThan(40);
      expect(await page.evaluate(() => document.documentElement.scrollHeight), caminho).toBe(768);
    };
    for (const caminho of ['/fila', '/estoque', '/clientes', '/caixa', '/cozinha', '/produtos', '/loja', '/nada', '/relatorios?de=2026-11-30&ate=2026-12-29']) {
      await abrirPronta(page, caminho, TERESA);
      await conferirEspaco(caminho);
    }
    await conferirRegrasDoDesign(page);
    if (width === 1366) {
      await page.setViewportSize({ width, height: 5000 }); // up to the end of what was earned: the list of cancelled orders below it is long
      const { y, height } = (await page.locator('section', { has: page.getByRole('heading', { name: 'Quanto ganhou' }) }).last().boundingBox())!;
      await page.screenshot({ path: '../docs/telas/demonstracao-relatorios.png', animations: 'disabled', clip: { x: 0, y: 0, width, height: Math.ceil(y + height) + 24 } });
      await page.setViewportSize({ width, height: 768 });
    }
    await abrirPronta(page, '/cozinha', { ...SESSAO, perfil: 'cozinha' });
    await conferirEspaco('a cozinha sem menu');
    await conferirRegrasDoDesign(page);
    await abrirPronta(page, '/venda', DONO);
    await pedir(page, 'X-bacon', 'X-salada', 'X-tudo', 'Refrigerante lata', 'Hambúrguer simples');
    await conferirEspaco('/venda');
    await page.getByLabel('Nome (opcional)').fill('Rosa'); // with the second button, the panel is as high as it gets
    for (const nome of ['Receber depois', /^Receber R\$/, /^Ver fila/]) {
      const { y, height } = (await botao(page, nome).boundingBox())!;
      expect(y + height).toBeLessThanOrEqual(768);
      await botao(page, nome).click({ trial: true }); // nothing is over it
    }
  });
}

test('o dono da demonstração lê por que não muda a loja nem as pessoas, e a sessão que acaba na volta ao início leva à entrada com calma', async ({ page, context, api, loja: _ }) => {
  await ligar(context);
  const pessoas = await simularLista(context, 'usuarios', [{ id: 2, nome: 'Atendente de exemplo', email: 'atendente@demonstracao.example', perfil: 'atendente', ativo: true }]);
  Object.assign(api.respostas, { '/api/loja/backup': { json: null }, '/api/loja': { json: { nome: 'Lanchonete Modelo', minutos_atraso: 15 } } });
  await abrirPronta(page, '/loja', DONO);
  pessoas.desvios.POST = recusa(403, FRASE);
  await botao(page, 'Editar loja').click();
  api.respostas['/api/loja'] = recusa(403, FRASE);
  await botao(janela(page), 'Salvar loja').click();
  await expect(aviso(page)).toHaveText(`Não deu certo. ${FRASE}`);
  await botao(janela(page), 'Fechar').click();
  await botao(page, 'Nova pessoa').click();
  for (const [nome, valor] of Object.entries({ Nome: 'Rui', 'E-mail': 'rui@demonstracao.example', 'Senha inicial': 'senha-do-rui' })) await campo(page, nome).fill(valor);
  await janela(page).getByRole('radio', { name: 'Cozinha' }).click();
  await botao(janela(page), 'Salvar pessoa').click();
  await expect(aviso(page)).toHaveText(`Não deu certo. ${FRASE}`);
  for (const nome of ['Fechar', 'Fechar sem salvar']) await botao(janela(page), nome).click();
  await botao(page, 'Atendente de exemplo').click();
  for (const nome of ['Desativar acesso', 'Sim, desativar']) await botao(janela(page), nome).click();
  await expect(aviso(page).last()).toHaveText(`Não deu certo. ${FRASE}`);
  await expect(page.getByRole('table')).toContainText('Ativo');

  // After the command everybody is somebody else: the next call of the open screen is refused.
  api.respostas['/api/produtos'] = VENCIDA;
  await chamar(page, '/produtos');
  await expect(aviso(page)).toHaveText('Sua sessão terminou. Escolha de novo por onde entrar.');
  await expect(entradas(page)).toHaveText(VER_COMO);
  await conferirTela(page, page.locator('body'), []);
  api.respostas['/api/demonstracao/entrar'] = { json: { ...DONO, token: 'outra.sessao.assinatura' } };
  api.respostas['/api/loja'] = { json: { nome: 'Lanchonete Modelo', minutos_atraso: 15 } };
  await botao(page, 'Ver como dono').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Loja');
});
