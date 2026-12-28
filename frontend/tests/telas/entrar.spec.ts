import { expect, test as base, type Page, type Request } from '@playwright/test';
import { abrirTela, conferirRegrasDoDesign } from './regras';

const EU = { nome: 'Ana Souza', perfil: 'atendente', loja: 'Lanchonete da Praça' };
const SESSAO = { ...EU, token: 'cabeca.corpo-de_teste.assinatura' };
const [EMAIL, SENHA] = ['ana@lanchonete.com.br', 'segredo-da-ana'];
const SEM_CONEXAO = 'Não foi possível falar com o sistema. Confira a internet e tente de novo.';
const TERMINOU = 'Sua sessão terminou. Entre de novo.';
const ESPERA = 'Muitas tentativas. Tente de novo em 12 minutos.';

type Resposta = { status?: number; json?: unknown; body?: string } | null; // null is a lost connection
const recusa = (status: number, detail: unknown): Resposta => ({ status, json: { detail } });
const INCORRETOS = recusa(401, 'E-mail ou senha incorretos');
const VENCIDA = recusa(401, 'Sessão inválida ou vencida');
const FORA_DO_AR: Resposta = { status: 502, body: '<h1>Bad Gateway</h1>' };

/** The API of a test, for every tab: the answer of each address, which the test changes as it goes, and what was sent to it. */
type Api = { respostas: Record<string, Resposta | Promise<Resposta>>; pedidos: Request[]; segurar: (caminho: string) => (resposta: Resposta) => void };
const test = base.extend<{ api: Api }>({
  api: [async ({ context }, usar) => {
    const respostas: Api['respostas'] = { '/api/entrar': { json: SESSAO }, '/api/eu': { json: EU } };
    const pedidos: Request[] = [];
    const segurar: Api['segurar'] = (caminho) => {
      let responder = (_: Resposta) => {};
      respostas[caminho] = new Promise((resolve) => { responder = resolve; });
      return responder;
    };
    await context.route((url) => url.pathname.startsWith('/api/'), async (rota) => {
      pedidos.push(rota.request());
      const resposta = await respostas[new URL(rota.request().url()).pathname];
      await (resposta ? rota.fulfill(resposta) : rota.abort());
    });
    await usar({ respostas, pedidos, segurar });
  }, { auto: true }],
});

const email = (page: Page) => page.getByLabel('E-mail');
const senha = (page: Page) => page.getByLabel('Senha');
const botao = (page: Page) => page.getByRole('button', { name: /^Entra/ });
const sair = (page: Page) => page.getByRole('button', { name: 'Sair' });
const aviso = (page: Page) => page.getByRole('alert');
const guardada = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('pdv-sessao') ?? 'null'));
const guardar = (page: Page, valor: string) => page.evaluate((texto) => localStorage.setItem('pdv-sessao', texto), valor);

async function entrar(page: Page) {
  await email(page).fill(EMAIL);
  await senha(page).fill(SENHA);
  await botao(page).click();
}

/** Opens an address as someone who entered before. */
async function abrirComSessao(page: Page, caminho = '/') {
  await abrirTela(page, '/entrar');
  await guardar(page, JSON.stringify(SESSAO));
  await abrirTela(page, caminho);
  await expect(sair(page)).toBeVisible();
}

for (const width of [1366, 360]) {
  test(`em ${width} px, cada estado das duas telas cumpre as regras do design, com um só botão verde`, async ({ page, api }) => {
    const conferir = async (verdes: string[]) => {
      await conferirRegrasDoDesign(page);
      await expect(page.locator('.bg-primary')).toHaveText(verdes);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), 'nada passa da largura da tela').toBe(width);
    };
    await page.setViewportSize({ width, height: 768 });
    await abrirTela(page, '/');
    await expect(page.getByRole('heading', { name: 'PDV Balcão' })).toBeVisible();
    await conferir(['Entrar']);
    if (width === 1366) await page.screenshot({ path: '../docs/telas/entrar.png', animations: 'disabled' });
    for (const resposta of [INCORRETOS, null]) {
      api.respostas['/api/entrar'] = resposta;
      await entrar(page);
      await expect(aviso(page)).toHaveText(resposta ? 'E-mail ou senha incorretos' : SEM_CONEXAO);
      await conferir(['Entrar']);
    }
    await abrirComSessao(page);
    await conferir([]);
    api.respostas['/api/eu'] = VENCIDA;
    await page.reload();
    await expect(aviso(page)).toHaveText(TERMINOU);
    await conferir(['Entrar']);
  });
}

test('só com o teclado a pessoa erra a senha, entra e sai, e a senha não fica em lugar nenhum', async ({ page, api }) => {
  const escritos: string[] = [];
  page.on('console', (mensagem) => escritos.push(mensagem.text()));
  const semSenha = async () => expect([...escritos, page.url(), await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie, history.state]))].join('\n')).not.toContain(SENHA);
  await abrirTela(page, '/');
  await expect(page).toHaveURL('/entrar');
  // What a password manager reads to fill the two fields.
  const atributos = (campo: Element) => ['type', 'name', 'autocomplete'].map((nome) => campo.getAttribute(nome));
  expect([await email(page).evaluate(atributos), await senha(page).evaluate(atributos)]).toEqual([['email', 'email', 'username'], ['password', 'senha', 'current-password']]);

  await expect(email(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(email(page)).toHaveAccessibleDescription('Digite o e-mail.');
  await page.keyboard.type(EMAIL);
  await page.keyboard.press('Enter');
  await expect(senha(page)).toHaveAccessibleDescription('Digite a senha.');
  await expect(senha(page)).toBeFocused();
  expect(api.pedidos).toEqual([]);

  api.respostas['/api/entrar'] = INCORRETOS;
  await page.keyboard.type(SENHA);
  await page.keyboard.press('Enter');
  await expect(senha(page)).toHaveAccessibleDescription('E-mail ou senha incorretos');
  await expect(senha(page)).toHaveValue('');
  await expect(senha(page)).toBeFocused();
  await expect(email(page)).toHaveValue(EMAIL);
  await expect(page.getByText(TERMINOU)).toHaveCount(0);

  api.respostas['/api/entrar'] = { json: SESSAO };
  await page.keyboard.type(SENHA);
  await page.keyboard.press('Tab');
  await expect(botao(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: EU.loja })).toBeVisible();
  await expect(page.getByText(EU.nome)).toBeVisible();
  expect(api.pedidos.map((pedido) => [pedido.method(), pedido.postDataJSON()])).toEqual(Array(2).fill(['POST', { email: EMAIL, senha: SENHA }]));
  expect(await guardada(page)).toEqual(SESSAO);
  await semSenha();

  await page.keyboard.press('Tab');
  await expect(sair(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/entrar');
  await expect(email(page)).toBeFocused();
  await expect(aviso(page)).toHaveCount(0);
  expect(await guardada(page)).toBeNull();
  await semSenha();
});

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

test('um 401 em qualquer chamada encerra a sessão, diz por quê, e a pessoa volta para onde estava', async ({ page, api }) => {
  await abrirComSessao(page, '/estoque');
  api.respostas['/api/produtos'] = VENCIDA;
  // No screen calls anything else yet, so the call is made with the client of the page itself.
  await page.evaluate("import('/src/api/cliente.ts').then(({ api }) => api('/produtos')).catch(() => {})");
  await expect(aviso(page)).toHaveText(TERMINOU);
  expect(await guardada(page)).toBeNull();
  // A wrong password is not a session that ended: its sentence takes the place of the other.
  api.respostas['/api/entrar'] = INCORRETOS;
  await entrar(page);
  await expect(aviso(page)).toHaveText('E-mail ou senha incorretos');
  api.respostas['/api/entrar'] = { json: SESSAO };
  await entrar(page);
  await expect(page).toHaveURL('/estoque');
});

test('a espera, a falta de conexão e a recusa sem frase aparecem por extenso, com a senha no campo para tentar de novo', async ({ page, api }) => {
  await abrirTela(page, '/entrar');
  const casos: [Resposta, string][] = [
    [recusa(429, ESPERA), ESPERA],
    [null, SEM_CONEXAO],
    [FORA_DO_AR, SEM_CONEXAO],
    [{ body: '<!doctype html>' }, SEM_CONEXAO],
    [recusa(422, [{ loc: ['body', 'senha'], msg: 'String should have at most 128 characters', type: 'string_too_long' }]), 'O sistema não aceitou o que foi enviado. Confira e tente de novo.'],
  ];
  for (const [i, [resposta, frase]] of casos.entries()) {
    api.respostas['/api/entrar'] = resposta;
    await (i ? page.keyboard.press('Enter') : entrar(page));
    await expect(aviso(page)).toHaveText(frase);
    await expect(senha(page)).toHaveValue(SENHA);
    await expect(botao(page)).toBeFocused();
  }
});

test('o botão não envia duas vezes', async ({ page, api }) => {
  const responder = api.segurar('/api/entrar');
  await abrirTela(page, '/entrar');
  await entrar(page);
  await botao(page).dblclick({ force: true });
  await senha(page).press('Enter');
  await expect(botao(page)).toHaveText('Entrando…');
  responder({ json: SESSAO });
  await expect(sair(page)).toBeVisible();
  expect(api.pedidos).toHaveLength(1);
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
});

test('o que está guardado e não é uma sessão conta como nenhuma, sem derrubar a página', async ({ page, api }) => {
  const erros: Error[] = [];
  page.on('pageerror', (erro) => erros.push(erro));
  await abrirTela(page, '/entrar');
  for (const valor of ['não é json', 'null', '[]', '"texto"', JSON.stringify(EU), JSON.stringify({ ...SESSAO, token: 7 }), JSON.stringify({ ...SESSAO, token: 'maçã→' })]) {
    await guardar(page, valor);
    await page.goto('/');
    await expect(email(page), valor).toBeVisible();
  }
  expect([erros, api.pedidos]).toEqual([[], []]);
});
