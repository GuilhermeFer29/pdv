import { expect } from '@playwright/test';
import { abrirTela, conferirRegrasDoDesign } from './regras';
import { abrirComSessao, aviso, botao, chamar, email, EMAIL, entrar, EU, FORA_DO_AR, guardada, guardar, INCORRETOS, recusa, sair, senha, SENHA, SESSAO, TERMINOU, test, VENCIDA } from './simulacao';

const SEM_CONEXAO = 'Não foi possível falar com o sistema. Confira a internet e tente de novo.';
const ESPERA = 'Muitas tentativas. Tente de novo em 12 minutos.';

for (const width of [1366, 360]) {
  test(`em ${width} px, cada estado das duas telas cumpre as regras do design, com um só botão verde`, async ({ page, api }) => {
    const conferir = async (verdes: string[]) => {
      await conferirRegrasDoDesign(page);
      await expect(page.locator('.bg-primary')).toHaveText(verdes);
      await expect(page.getByText('Esqueceu a senha? Peça uma nova ao dono da loja.')).toHaveCount(verdes.length); // in every state of the screen of entering, and in no other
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
    api.respostas['/api/produtos'] = VENCIDA;
    await chamar(page, '/produtos');
    await expect(aviso(page)).toHaveText(TERMINOU);
    await conferir(['Entrar']);
  });
}

test('só com o teclado a pessoa erra a senha, entra e sai, e a senha não fica em lugar nenhum', async ({ page, api }) => {
  const escritos: string[] = [];
  page.on('console', (mensagem) => escritos.push(mensagem.text()));
  const semSenha = async () => expect([...escritos, page.url(), await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie, history.state]))].join('\n')).not.toContain(SENHA);
  // Any address, and not only the first one, asks who it is.
  for (const caminho of ['/clientes/12', '/']) {
    await abrirTela(page, caminho);
    await expect(page).toHaveURL(/\/entrar\b/);
  }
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
  await expect(page.getByRole('navigation').getByText(EU.loja)).toBeVisible();
  await expect(page.getByText(EU.nome)).toBeVisible();
  expect(api.pedidos.map((pedido) => [pedido.method(), pedido.postDataJSON()])).toEqual(Array(2).fill(['POST', { email: EMAIL, senha: SENHA }]));
  expect(await guardada(page)).toEqual(SESSAO);
  await semSenha();

  await page.reload();
  await expect(sair(page)).toBeVisible();
  await page.keyboard.press('Shift+Tab');
  await expect(sair(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/entrar');
  await expect(email(page)).toBeFocused();
  await expect(aviso(page)).toHaveCount(0);
  expect(await guardada(page)).toBeNull();
  await semSenha();
});

test('um 401 em qualquer chamada encerra a sessão e diz por quê, e o de uma senha errada não encerra nenhuma', async ({ page, api }) => {
  api.respostas['/api/produtos'] = VENCIDA;
  // The second time the call finds no session stored: another tab left.
  for (const outraAbaSaiu of [false, true]) {
    await abrirComSessao(page);
    if (outraAbaSaiu) await page.evaluate(() => localStorage.clear());
    await chamar(page, '/produtos');
    await expect(aviso(page)).toHaveText(TERMINOU);
    expect(await guardada(page)).toBeNull();
  }
  expect(await api.pedidos[0]?.headerValue('authorization')).toBe(`Bearer ${SESSAO.token}`);
  // A session that another tab has just opened survives a wrong password in this one, whose sentence takes the place of the other.
  await guardar(page, JSON.stringify(SESSAO));
  api.respostas['/api/entrar'] = INCORRETOS;
  await entrar(page);
  await expect(aviso(page)).toHaveText('E-mail ou senha incorretos');
  expect(await guardada(page)).toEqual(SESSAO);
});

test('a espera, a falta de conexão e a recusa sem frase aparecem por extenso, com a senha no campo para tentar de novo', async ({ page, api }) => {
  await abrirTela(page, '/entrar');
  const casos: [typeof FORA_DO_AR, string][] = [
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
