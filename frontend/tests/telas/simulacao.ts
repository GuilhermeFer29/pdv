import { expect, test as base, type Page, type Request } from '@playwright/test';
import { abrirTela } from './regras';

export const EU = { nome: 'Ana Souza', perfil: 'cozinha', loja: 'Lanchonete da Praça' }; // the kitchen has no screen yet, so it stays at the address of the site itself
export const SESSAO = { ...EU, token: 'cabeca.corpo-de_teste.assinatura' };
export const DONO = { ...SESSAO, nome: 'Davi Reis', perfil: 'dono' };
export const [EMAIL, SENHA] = ['ana@lanchonete.com.br', 'segredo-da-ana'];
export const TERMINOU = 'Sua sessão terminou. Entre de novo.';

export type Resposta = { status?: number; json?: unknown; body?: string } | null; // null is a lost connection
export const recusa = (status: number, detail: unknown): Resposta => ({ status, json: { detail } });
export const INCORRETOS = recusa(401, 'E-mail ou senha incorretos');
export const VENCIDA = recusa(401, 'Sessão inválida ou vencida');
export const FORA_DO_AR: Resposta = { status: 502, body: '<h1>Bad Gateway</h1>' };

/** The API of a test, for every tab: the answer of each address, which the test changes as it goes, and what was sent to it. An address without an answer is a lost connection. */
type Api = { respostas: Record<string, Resposta | Promise<Resposta>>; pedidos: Request[]; segurar: (caminho: string) => (resposta: Resposta) => void };
export const test = base.extend<{ api: Api }>({
  api: [async ({ context }, usar) => {
    const respostas: Api['respostas'] = { '/api/entrar': { json: SESSAO } };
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
    // A screen that asks by itself would send its last question to the API of this machine, without the answers of the test.
    await Promise.all(context.pages().map((aba) => aba.goto('about:blank')));
  }, { auto: true }],
});

export const email = (page: Page) => page.getByLabel('E-mail');
export const senha = (page: Page) => page.getByLabel('Senha');
export const botao = (page: Page) => page.getByRole('button', { name: /^Entra/ });
export const sair = (page: Page) => page.getByRole('button', { name: 'Sair' });
export const aviso = (page: Page) => page.getByRole('alert');
export const guardada = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('pdv-sessao') ?? 'null'));
export const guardar = (page: Page, valor: string) => page.evaluate((texto) => localStorage.setItem('pdv-sessao', texto), valor);

export async function entrar(page: Page) {
  await email(page).fill(EMAIL);
  await senha(page).fill(SENHA);
  await botao(page).click();
}

/** Opens an address as someone who entered before. */
export async function abrirComSessao(page: Page, caminho = '/', quem = SESSAO) {
  await abrirTela(page, '/entrar');
  await guardar(page, JSON.stringify(quem));
  await abrirTela(page, caminho);
  await expect(sair(page)).toBeVisible();
}

/** A call that a screen would make, with the client of the page itself. */
export const chamar = (page: Page, caminho: string) => page.evaluate(`import('/src/api/cliente.ts').then(({ api }) => api('${caminho}')).catch(() => {})`);
