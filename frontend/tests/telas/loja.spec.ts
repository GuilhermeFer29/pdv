import { expect, type Page } from '@playwright/test';
import { abrirPronta, botao, campo, conferirErros, conferirTela, deuCerto, fecharSemSalvar, janela, linhas, naoSalvou, salvar, salvarSemConexao, segurar, SEM_CONEXAO, simularLista, teclar, titulo, type Item } from './cadastro';
import { aviso, DONO as SESSAO_DO_DONO, guardada, recusa, test as base } from './simulacao';

const DONO = { ...SESSAO_DO_DONO, token: `cabeca.${btoa(JSON.stringify({ sub: '1', exp: 4102444800 })).replace(/=+$/, '')}.assinatura` }; // the second part is what the API writes there: the number of the person (`sub`)
const PESSOAS: Item[] = [
  { id: 2, nome: 'Bia Lima', email: 'bia@lanchonete.com.br', perfil: 'atendente', ativo: true },
  { id: 3, nome: 'Caio Dias', email: 'caio@lanchonete.com.br', perfil: 'cozinha', ativo: false },
  { id: 1, nome: 'Davi Reis', email: 'davi@lanchonete.com.br', perfil: 'dono', ativo: true },
  { id: 4, nome: 'Davi Reis', email: 'davi.pai@lanchonete.com.br', perfil: 'dono', ativo: true }, // only the number tells this one from who is in
];
const RUI = { nome: 'Rui Alves', email: 'rui@lanchonete.com.br', perfil: 'atendente', senha: ' lanche na praça' };
const REPETIDO = 'Já existe um usuário com esse e-mail';
const CRIADO = 'Acesso de Rui Alves criado. Passe o e-mail e a senha para essa pessoa.';

const test = base.extend<{ pessoas: Awaited<ReturnType<typeof simularLista>> }>({
  hasTouch: true,
  pessoas: async ({ context, api }, usar) => {
    api.respostas['/api/loja'] = { json: { nome: 'Lanchonete da Praça', minutos_atraso: 15 } };
    api.respostas['/api/loja/backup'] = { json: { ultima: '2026-12-29T03:00:12-03:00', atrasado: false } };
    await usar(await simularLista(context, 'usuarios', PESSOAS));
  },
});
const abrir = (page: Page) => abrirPronta(page, '/loja', DONO);
const menu = (page: Page) => page.getByRole('navigation', { name: 'Principal' });
const perfil = (page: Page, nome: string) => janela(page).getByRole('radio', { name: nome, exact: true });

for (const width of [1366, 1024]) {
  test(`em ${width} px, a tela e as três janelas cumprem as regras do design, com um só botão verde em cada uma`, async ({ page, pessoas }) => {
    await page.setViewportSize({ width, height: 768 });
    await abrir(page);
    await conferirTela(page, page.locator('body'), ['Nova pessoa']);
    if (width === 1366) await page.screenshot({ path: '../docs/telas/loja.png', animations: 'disabled' });
    for (const [abre, salva] of [['Editar loja', 'Salvar loja'], ['Nova pessoa', 'Salvar pessoa']] as const) {
      await botao(page, abre).click();
      await campo(page, abre === 'Editar loja' ? 'Nome da loja' : 'Nome').fill('A');
      await salvar(page);
      await conferirTela(page, janela(page), [salva]);
      await fecharSemSalvar(page);
    }
    pessoas.itens = [{ ...PESSOAS[0]!, nome: 'X'.repeat(120), email: `${'y'.repeat(60)}@${'z'.repeat(60)}.com.br` }]; // as long as the API takes
    await page.reload();
    await conferirTela(page, page.locator('body'), ['Nova pessoa']);
    await botao(page, 'X'.repeat(120)).click();
    await conferirTela(page, janela(page), []);
    pessoas.desvios.POST = null;
    for (const nome of ['Desativar acesso', 'Sim, desativar']) await botao(janela(page), nome).tap();
    await naoSalvou(page);
    await conferirTela(page, janela(page), []);
  });
}

test('o nome novo da loja aparece no menu na hora, e o tempo de atraso vai de 1 a 240 minutos', async ({ page, api, pessoas: _ }) => {
  await abrir(page);
  await expect(page.getByText('Um pedido conta como atrasado a partir de 15 minutos.')).toBeVisible();
  await botao(page, 'Editar loja').press('Enter');
  const [nome, minutos] = [campo(page, 'Nome da loja'), campo(page, 'Minutos para contar como atrasado')];
  await expect(minutos).toHaveValue('15');
  await conferirErros(page, [
    [nome, 'Digite o nome da loja, com pelo menos 2 letras.', ['', ' A '], ' Lanches do Davi '],
    [minutos, 'Digite um número de 1 a 240.', ['', '0', '241', '1,5', 'dez', '-5'], '240'],
  ]);
  const enviados = () => api.pedidos.filter((pedido) => pedido.method() === 'PUT').map((pedido) => pedido.postDataJSON() as unknown);
  expect(enviados()).toEqual([]);
  api.respostas['/api/loja'] = null;
  await salvarSemConexao(page);
  await expect(menu(page)).toContainText('Lanchonete da Praça');
  api.respostas['/api/loja'] = { json: { nome: 'Lanches do Davi', minutos_atraso: 1 } };
  await minutos.fill('1');
  await minutos.press('Enter');
  await deuCerto(page, 'Dados da loja alterados.');
  await expect(menu(page)).toContainText('Lanches do Davi');
  await expect(page.getByText('Um pedido conta como atrasado a partir de 1 minuto.')).toBeVisible();
  expect(enviados()).toEqual([240, 1].map((minutos_atraso) => ({ nome: 'Lanches do Davi', minutos_atraso })));
  expect(await guardada(page)).toEqual({ ...DONO, loja: 'Lanches do Davi' });
  const responder = api.segurar('/api/loja'); // whoever leaves while it is being saved, as another tab does, is not brought back by the answer
  await botao(page, 'Editar loja').click();
  await salvar(page);
  await page.evaluate(() => localStorage.clear());
  responder({ json: { nome: 'Outro nome', minutos_atraso: 1 } });
  await deuCerto(page, 'Dados da loja alterados.');
  expect(await guardada(page)).toBeNull();
});

test('a lista diz quem entra, com que e-mail, o perfil e se está ativa, e a falha ao carregar deixa tentar de novo', async ({ page, pessoas }) => {
  pessoas.desvios.GET = null;
  await abrir(page);
  await expect(aviso(page)).toHaveText(`Não deu certo. ${SEM_CONEXAO}`);
  pessoas.desvios = {};
  await botao(page, 'Tentar de novo').press('Enter');
  await expect(titulo(page)).toBeFocused();
  await expect(page.getByRole('columnheader')).toHaveText(['Pessoa', 'E-mail', 'Perfil', 'Acesso']);
  await expect(linhas(page)).toHaveText(['Bia Limabia@lanchonete.com.brAtendenteAtivo', 'Caio Diascaio@lanchonete.com.brCozinhaDesativado', 'Davi ReisVocêdavi@lanchonete.com.brDonoAtivo', 'Davi Reisdavi.pai@lanchonete.com.brDonoAtivo']);
});

test('só com o teclado o dono cria um acesso, lendo o que cada perfil pode fazer e vendo a senha antes de salvar', async ({ page, pessoas }) => {
  await abrir(page);
  await botao(page, 'Nova pessoa').press('Enter');
  await expect(janela(page).getByRole('listitem')).toHaveText(['Dono: faz tudo, inclusive mudar preços, a loja e as pessoas.', 'Atendente: vende e cuida dos clientes. Não muda preços nem pessoas.', 'Cozinha: vê os pedidos e avisa quando ficam prontos.']);
  await expect(janela(page).getByRole('radio', { checked: true })).toHaveCount(0);
  await teclar(page, ' Rui Alves ', 'Tab', ' Rui@Lanchonete.com.br ');
  await perfil(page, 'Dono').focus();
  await teclar(page, 'ArrowRight', 'Tab', RUI.senha, 'Tab');
  const senha = campo(page, 'Senha inicial');
  for (const [tipo, troca] of [['password', 'Mostrar senha'], ['text', 'Esconder senha'], ['password', 'Mostrar senha']] as const) {
    await expect(senha).toHaveAttribute('type', tipo);
    await expect(botao(janela(page), troca)).toBeFocused();
    await teclar(page, 'Enter');
  }
  expect(await janela(page).locator('input:not([type="radio"])').evaluateAll((campos) => campos.map((cada) => cada.getAttribute('autocomplete')))).toEqual(['off', 'off', 'new-password']); // the browser neither fills the password of the owner here nor keeps the e-mail for later
  await senha.press('Enter');
  await deuCerto(page, CRIADO);
  await expect(botao(page, 'Nova pessoa')).toBeFocused();
  expect(pessoas.enviados).toEqual([['POST', RUI]]);
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state]) + document.cookie + location.href)).not.toContain(RUI.senha);
});

test('o que falta ou está errado aparece embaixo do campo, também o e-mail repetido, sem perder o que foi digitado', async ({ page, pessoas }) => {
  await abrir(page);
  await botao(page, 'Nova pessoa').click();
  await salvar(page);
  await expect(janela(page).getByRole('radiogroup', { name: 'Perfil' })).toHaveAccessibleDescription('Escolha o perfil.');
  await conferirErros(page, [
    [campo(page, 'Nome'), 'Digite o nome, com pelo menos 2 letras.', ['', ' R '], RUI.nome],
    [campo(page, 'E-mail'), 'Digite o e-mail inteiro, como ana@lanchonete.com.br.', ['', 'rui', 'rui@lanchonete', 'rui @lanchonete.com', 'rui@lanchonete..com', 'rui..alves@lanchonete.com'], RUI.email],
  ]);
  await perfil(page, 'Atendente').click();
  await conferirErros(page, [[campo(page, 'Senha inicial'), 'A senha precisa de pelo menos 8 letras ou números.', ['', '1234567'], RUI.senha]]);
  expect(pessoas.enviados).toEqual([]);
  pessoas.desvios.POST = recusa(409, REPETIDO);
  await salvar(page);
  await expect(campo(page, 'E-mail')).toHaveAccessibleDescription(REPETIDO);
  await expect(campo(page, 'E-mail')).toBeFocused();
  await expect(campo(page, 'Senha inicial')).toHaveValue(RUI.senha);
});

test('sem conexão o acesso não é criado duas vezes, e quem muda os dados antes de tentar de novo não lê que deu certo sem ter dado', async ({ page, pessoas }) => {
  await abrir(page);
  const outroRui = { ...PESSOAS[0]!, id: 90, nome: RUI.nome };
  // How the first try ended, who was there before, who came in meanwhile, the password of the second try and whether it may say that it worked.
  for (const [queda, antes, chegou, senha, criou] of [
    ['gravou e caiu', [], [], RUI.senha, true],
    ['gravou e caiu', [], [], 'outra senha', false], // it was saved with the first one, and the API does not change it
    [null, [{ ...outroRui, email: RUI.email }], [], RUI.senha, false],
    [null, [], [outroRui], RUI.senha, true],
  ] as const) {
    Object.assign(pessoas, { itens: [...antes, ...PESSOAS], enviados: [], desvios: { POST: queda } });
    await page.reload();
    await botao(page, 'Nova pessoa').tap();
    for (const [nome, valor] of Object.entries({ Nome: RUI.nome, 'E-mail': RUI.email, 'Senha inicial': RUI.senha })) await campo(page, nome).fill(valor);
    await perfil(page, 'Atendente').tap();
    await salvarSemConexao(page);
    pessoas.itens = [...chegou, ...pessoas.itens];
    pessoas.desvios.POST = chegou.length ? undefined : recusa(409, REPETIDO);
    await campo(page, 'Senha inicial').fill(senha);
    await salvar(page, criou ? CRIADO : undefined);
    if (!criou) await expect(campo(page, 'E-mail')).toHaveAccessibleDescription(REPETIDO);
    if (!criou) await fecharSemSalvar(page);
    await expect(linhas(page)).toHaveCount(5 + chegou.length);
    expect(pessoas.enviados).toHaveLength(criou && queda ? 1 : 2);
  }
});

test('desativar pergunta antes, na mesma janela, e só vale para outra pessoa que ainda está ativa', async ({ page, pessoas }) => {
  await abrir(page);
  await page.getByText('bia@lanchonete.com.br').tap({ force: true });
  await expect(janela(page)).toContainText('Atendente: vende e cuida dos clientes.');
  for (const desistir of ['Não desativar', 'Fechar']) {
    await botao(janela(page), 'Desativar acesso').press('Enter');
    await expect(aviso(page)).toHaveText('Desativar este acesso? Bia Lima sai do sistema na hora e não entra mais. O que essa pessoa fez continua registrado. Dá para reativar depois, nesta mesma tela.');
    await expect(botao(janela(page), 'Não desativar')).toBeFocused();
    await botao(janela(page), desistir).press('Enter');
    if (desistir !== 'Fechar') await expect(botao(janela(page), 'Desativar acesso')).toBeFocused();
  }
  await expect(botao(page, 'Bia Lima')).toBeFocused();
  expect(pessoas.enviados).toEqual([]);
  await botao(page, 'Bia Lima').click();
  const responder = segurar(pessoas.desvios, 'POST');
  for (const nome of ['Desativar acesso', 'Sim, desativar']) await botao(janela(page), nome).tap();
  for (const nome of ['Desativando…', 'Não desativar', 'Desativando…']) await botao(janela(page), nome).click({ force: true }); // while it is sent, none of them does anything
  await teclar(page, 'Escape');
  await expect(janela(page)).toBeVisible();
  responder();
  await deuCerto(page, 'Bia Lima não entra mais no sistema.');
  await expect(linhas(page).first()).toContainText('Desativado');
  expect(pessoas.enviados).toEqual([['POST /2/desativar', null]]);
  for (const [linha, frase, botoes] of [[1, 'Este acesso está desativado.', ['Fechar', 'Criar senha nova', 'Reativar acesso']], [2, 'Este é o seu acesso. Só outro dono pode desativar.', ['Fechar', 'Trocar a minha senha']], [3, 'Dono: faz tudo', ['Fechar', 'Criar senha nova', 'Desativar acesso']]] as const) {
    await linhas(page).nth(linha).getByRole('button').click();
    await expect(janela(page)).toContainText(frase);
    await expect(janela(page).getByRole('button')).toHaveText([...botoes]);
    if (linha !== 3) await teclar(page, 'Escape');
  }
  pessoas.desvios = { GET: null }; // the list does not come after it, and with it goes the row that had the focus
  for (const nome of ['Desativar acesso', 'Sim, desativar']) await botao(janela(page), nome).tap();
  await deuCerto(page, 'Davi Reis não entra mais no sistema.');
  await expect(aviso(page)).toHaveText(`Não deu certo. ${SEM_CONEXAO}`);
  await expect(titulo(page)).toBeFocused();
});

test('o dono lê quando foi a última cópia dos dados, e o aviso se passou de dois dias ou se nunca houve uma', async ({ page, api, pessoas: _ }) => {
  await abrir(page);
  const painel = page.locator('section', { has: page.getByRole('heading', { name: 'Backup', level: 2 }) }).last();
  await expect(painel.getByRole('paragraph')).toHaveText('A última cópia dos dados foi em 29/12/2026 03:00. O sistema faz uma por dia, sozinho, e guarda as 30 mais novas.');
  for (const [ultima, frase] of [['2026-12-26T06:00:12Z', 'A última cópia dos dados foi em 26/12/2026 03:00, há mais de dois dias.'], [null, 'Ainda não há nenhuma cópia dos dados.']] as const) {
    api.respostas['/api/loja/backup'] = { json: { ultima, atrasado: true } };
    for (const width of [1366, 1024]) {
      await page.setViewportSize({ width, height: 768 });
      await page.reload();
      await expect(painel.getByRole('status')).toHaveText(`Atenção. ${frase} Chame quem instalou o sistema.`);
      await conferirTela(page, page.locator('body'), ['Nova pessoa']);
    }
  }
  api.respostas['/api/loja/backup'] = { json: null }; // where nobody makes copies, as in development
  await page.reload();
  await expect(linhas(page).first()).toBeVisible();
  await expect(painel).toHaveCount(0);
  expect((await page.request.get('/favicon.svg')).headers()['content-type']).toContain('image/svg+xml');
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/favicon.svg');
});
