import { expect, type Page } from '@playwright/test';
import { abrirPronta, botao, campo, conferirErros, conferirTela, deuCerto, fecharSemSalvar, janela, linhas, naoSalvou, PERGUNTA, salvar, segurar, simularLista, teclar, titulo, type Item } from './cadastro';
import { aviso, DONO as SESSAO_DO_DONO, guardada, guardar, recusa, SESSAO, TERMINOU, test as base, VENCIDA } from './simulacao';

const DONO = { ...SESSAO_DO_DONO, token: `cabeca.${btoa(JSON.stringify({ sub: '1', exp: 4102444800 })).replace(/=+$/, '')}.assinatura` }; // the second part is what the API writes there: the number of the person (`sub`)
const NOVA_SESSAO = { ...DONO, token: `${DONO.token}-nova` };
const PESSOAS: Item[] = [
  { id: 2, nome: 'Bia Lima', email: 'bia@lanchonete.com.br', perfil: 'atendente', ativo: true },
  { id: 3, nome: 'Caio Dias', email: 'caio@lanchonete.com.br', perfil: 'cozinha', ativo: false },
  { id: 1, nome: 'Davi Reis', email: 'davi@lanchonete.com.br', perfil: 'dono', ativo: true },
];
const [ATUAL, NOVA, EU] = ['a senha de hoje', ' lanche na praça ', 'Davi Reis Você'];
const NAO_CONFERE = 'A senha atual não confere, e nada mudou. Confira e tente de novo.';
const CURTA = 'A senha precisa de pelo menos 8 letras ou números.';
const DUVIDA = 'Não deu certo. Não dá para saber se a senha foi trocada, porque a resposta não chegou. Salve de novo';
const criada = (nome: string) => `Senha nova de ${nome} criada. Passe a senha para essa pessoa.`;

const test = base.extend<{ pessoas: Awaited<ReturnType<typeof simularLista>> }>({
  hasTouch: true,
  pessoas: async ({ context, page, api }, usar) => {
    api.respostas['/api/loja'] = { json: { nome: 'Lanchonete da Praça', minutos_atraso: 15 } };
    api.respostas['/api/loja/backup'] = { json: null };
    api.respostas['/api/eu/senha'] = { json: NOVA_SESSAO };
    const pessoas = await simularLista(context, 'usuarios', PESSOAS);
    await abrirPronta(page, '/loja', DONO);
    await usar(pessoas);
  },
});
/** Opens the window of a person and, in it, the one of the password, which takes its place. */
const abrirSenha = async (page: Page, pessoa: string) => {
  await botao(page, pessoa).tap();
  await botao(janela(page), pessoa === EU ? 'Trocar a minha senha' : 'Criar senha nova').tap();
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  await expect(janela(page)).toHaveAccessibleName(pessoa === EU ? 'Trocar a minha senha' : `Senha nova de ${pessoa}`);
};
const preencherMinha = async (page: Page) => {
  await abrirSenha(page, EU);
  for (const [nome, valor] of [['Senha atual', ATUAL], ['Senha nova', NOVA]] as const) await campo(page, nome).fill(valor);
};
const daPessoa = (page: Page) => expect(janela(page).getByRole('button'));
const semSenhaGuardada = async (page: Page) => expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state]) + document.cookie + location.href)).not.toMatch(new RegExp(`${ATUAL}|${NOVA.trim()}`));

for (const width of [1366, 1024]) {
  test(`em ${width} px, as janelas de cada pessoa e as da senha cumprem as regras do design, com um só botão verde nas da senha`, async ({ page, pessoas: _ }) => {
    await page.setViewportSize({ width, height: 768 });
    for (const pessoa of ['Bia Lima', 'Caio Dias', EU]) {
      await botao(page, pessoa).tap();
      await conferirTela(page, janela(page), []);
      await teclar(page, 'Escape');
      if (pessoa === 'Caio Dias') continue;
      await abrirSenha(page, pessoa);
      await salvar(page);
      await expect(campo(page, 'Senha nova')).toHaveAccessibleDescription(CURTA);
      await conferirTela(page, janela(page), ['Salvar senha']);
      if (width === 1366) await page.screenshot({ path: '../docs/telas/senhas.png', animations: 'disabled' });
      await teclar(page, 'Escape');
    }
  });
}

test('só com o teclado o dono cria uma senha para alguém, vendo-a antes de salvar, numa janela que toma o lugar da outra', async ({ page, pessoas }) => {
  await botao(page, 'Bia Lima').press('Enter');
  await daPessoa(page).toHaveText(['Fechar', 'Criar senha nova', 'Desativar acesso']);
  await botao(janela(page), 'Desativar acesso').press('Enter');
  await daPessoa(page).toHaveText(['Fechar', 'Não desativar', 'Sim, desativar']); // while it asks, there is nothing else to touch
  await botao(janela(page), 'Não desativar').press('Enter');
  await botao(janela(page), 'Criar senha nova').press('Enter');
  await expect(janela(page)).toContainText('Anote a senha para passar à pessoa. Onde ela já estiver dentro do sistema, vai precisar entrar de novo.');
  const senha = campo(page, 'Senha nova');
  await expect(janela(page).locator('input')).toHaveCount(1);
  await expect(senha).toBeFocused();
  await expect(senha).toHaveAttribute('autocomplete', 'new-password'); // the browser does not fill the password of the owner here
  await conferirErros(page, [[senha, CURTA, ['', '1234567'], NOVA]]);
  await teclar(page, 'Tab');
  for (const [tipo, troca] of [['password', 'Mostrar senha'], ['text', 'Esconder senha'], ['password', 'Mostrar senha']] as const) {
    await expect(senha).toHaveAttribute('type', tipo);
    await expect(botao(janela(page), troca)).toBeFocused();
    await teclar(page, 'Enter');
  }
  expect(pessoas.enviados).toEqual([]);
  await senha.press('Enter');
  await deuCerto(page, criada('Bia Lima'));
  await expect(botao(page, 'Bia Lima')).toBeFocused();
  expect(pessoas.enviados).toEqual([['PUT /2/senha', { senha: NOVA }]]);
  expect(await guardada(page)).toEqual(DONO);
  await semSenhaGuardada(page);
});

test('o dono troca a própria senha com a atual e continua dentro, com a sessão nova', async ({ page, api, pessoas }) => {
  await botao(page, EU).tap();
  await daPessoa(page).toHaveText(['Fechar', 'Trocar a minha senha']);
  await teclar(page, 'Escape');
  await abrirSenha(page, EU);
  const [atual, nova] = [campo(page, 'Senha atual'), campo(page, 'Senha nova')];
  const enviados = () => api.pedidos.filter((pedido) => pedido.url().endsWith('/eu/senha')).map((pedido) => [pedido.method(), pedido.postDataJSON()]);
  await expect(atual).toBeFocused();
  expect(await janela(page).locator('input').evaluateAll((campos) => campos.map((cada) => ['type', 'autocomplete', 'maxlength'].map((nome) => cada.getAttribute(nome))))).toEqual([['password', 'current-password', '128'], ['password', 'new-password', '128']]);
  await conferirErros(page, [[atual, 'Digite a sua senha atual.', [''], 'não é esta'], [nova, CURTA, ['1234567'], NOVA]]);
  expect(enviados()).toEqual([]);
  // The wrong one is said below its field, and the wait of the API below the form. Nothing that was typed is lost.
  api.respostas['/api/eu/senha'] = recusa(403, NAO_CONFERE);
  await conferirErros(page, [[atual, NAO_CONFERE, ['não é esta'], ATUAL]]);
  api.respostas['/api/eu/senha'] = recusa(429, 'Muitas tentativas. Tente de novo em 12 minutos.');
  await salvar(page);
  await expect(aviso(page)).toHaveText('Não deu certo. Muitas tentativas. Tente de novo em 12 minutos.');
  await expect(nova).toHaveValue(NOVA);
  expect(await guardada(page)).toEqual(DONO);

  api.respostas['/api/eu/senha'] = { json: NOVA_SESSAO };
  await salvar(page, 'A sua senha foi trocada. Nos outros aparelhos, entre de novo com ela.');
  expect(enviados().at(-1)).toEqual(['PUT', { senha_atual: ATUAL, senha_nova: NOVA }]);
  expect(await guardada(page)).toEqual(NOVA_SESSAO);
  // The list that comes after it already goes with the new session: the old one is not valid any more.
  expect(await api.pedidos.at(-1)?.headerValue('authorization')).toBe(`Bearer ${NOVA_SESSAO.token}`);
  await expect(botao(page, EU)).toBeFocused();
  expect(pessoas.enviados).toEqual([]);
  await semSenhaGuardada(page);
});

test('quem saiu ou deu lugar a outra pessoa enquanto trocava a senha não é posto de volta, e quem perdeu a vez para outro dono sai', async ({ page, api, pessoas: _ }) => {
  for (const depois of [null, SESSAO]) {
    await preencherMinha(page);
    const responder = api.segurar('/api/eu/senha');
    await salvar(page);
    await expect(botao(janela(page), 'Salvando…')).toBeVisible();
    await guardar(page, JSON.stringify(depois)); // as another tab does
    responder({ json: NOVA_SESSAO });
    await expect(janela(page)).toHaveCount(0);
    expect(await guardada(page)).toEqual(depois);
    await abrirPronta(page, '/loja', DONO);
  }
  await preencherMinha(page);
  api.respostas['/api/eu/senha'] = VENCIDA;
  await salvar(page);
  await expect(aviso(page)).toHaveText(TERMINOU);
  expect(await guardada(page)).toBeNull();
});

test('se a resposta da troca da própria senha se perde, a tela não diz que nada foi salvo, e a sessão que já não vale leva à tela de entrar', async ({ page, api, pessoas: _ }) => {
  await preencherMinha(page);
  api.respostas['/api/eu/senha'] = null;
  await salvar(page);
  await expect(aviso(page)).toHaveText(`${DUVIDA}. Se o sistema pedir para entrar, use a senha nova.`);
  await expect(campo(page, 'Senha nova')).toHaveValue(NOVA);
  api.respostas['/api/eu/senha'] = VENCIDA; // it had been changed, and the session of before is not valid any more
  await salvar(page);
  await expect(aviso(page)).toHaveText(TERMINOU);
  await semSenhaGuardada(page);
});

test('sem conexão a senha digitada continua na janela, que pergunta antes de fechar e a esquece ao fechar', async ({ page, pessoas }) => {
  await abrirSenha(page, 'Bia Lima');
  await campo(page, 'Senha nova').fill(NOVA);
  await botao(janela(page), 'Fechar').tap();
  await expect(aviso(page)).toHaveText(PERGUNTA);
  await botao(janela(page), 'Continuar editando').tap();
  pessoas.desvios.PUT = null;
  await salvar(page);
  await expect(aviso(page)).toHaveText(`${DUVIDA}: vale a última que você salvar.`);
  pessoas.desvios = {};
  await salvar(page, criada('Bia Lima'));
  expect(pessoas.enviados).toEqual(Array(2).fill(['PUT /2/senha', { senha: NOVA }]));
  await abrirSenha(page, 'Bia Lima');
  await campo(page, 'Senha nova').fill(NOVA);
  await fecharSemSalvar(page);
  await expect(botao(page, 'Bia Lima')).toBeFocused();
  await abrirSenha(page, 'Bia Lima');
  await expect(campo(page, 'Senha nova')).toHaveValue('');
});

test('quem foi desativado volta com um toque, uma vez só, e depois de uma falha ainda dá para criar a senha', async ({ page, pessoas }) => {
  await botao(page, 'Caio Dias').tap();
  await expect(janela(page)).toContainText('Este acesso está desativado. Reativado, a pessoa entra com a senha que já tinha, ou com uma nova.');
  await daPessoa(page).toHaveText(['Fechar', 'Criar senha nova', 'Reativar acesso']);
  pessoas.desvios.POST = null;
  await botao(janela(page), 'Reativar acesso').tap();
  await naoSalvou(page);
  await botao(janela(page), 'Criar senha nova').tap();
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  await campo(page, 'Senha nova').fill(NOVA);
  await salvar(page, criada('Caio Dias'));
  await expect(titulo(page)).toBeFocused(); // the list was read again, and the row that had opened the window is another one
  await expect(linhas(page).nth(1)).toContainText('Desativado');
  await botao(page, 'Caio Dias').tap();
  const responder = segurar(pessoas.desvios, 'POST');
  await botao(janela(page), 'Reativar acesso').tap();
  for (const nome of ['Reativando…', 'Criar senha nova', 'Fechar']) await botao(janela(page), nome).click({ force: true }); // while it is sent, none of them does anything
  await teclar(page, 'Escape');
  await expect(janela(page)).toHaveAccessibleName('Caio Dias');
  responder();
  await deuCerto(page, 'Caio Dias pode entrar de novo no sistema.');
  await expect(linhas(page).nth(1)).toHaveText('Caio Diascaio@lanchonete.com.brCozinhaAtivo');
  await expect(botao(page, 'Caio Dias')).toBeFocused();
  expect(pessoas.enviados).toEqual([['POST /3/reativar', null], ['PUT /3/senha', { senha: NOVA }], ['POST /3/reativar', null]]);
});
