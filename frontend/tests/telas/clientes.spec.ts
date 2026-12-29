import { expect, type Page } from '@playwright/test';
import { abrirPronta, botao, campo, conferirErros, conferirTela, deuCerto, fecharSemSalvar, janela, linhas, PERGUNTA, salvar, salvarSemConexao, SEM_CONEXAO, simularLista, teclar, titulo, type Item } from './cadastro';
import { aviso, FORA_DO_AR, guardada, recusa, SESSAO, test as base } from './simulacao';

const ATENDENTE = { ...SESSAO, perfil: 'atendente' };
const FLORES = { logradouro: 'Rua das Flores', numero: '120', bairro: 'Centro', complemento: 'Apto 31', referencia: 'Portão azul' };
const BREJO = { logradouro: 'Estrada do Brejo', numero: 's/n', bairro: 'Vila Nova', complemento: '', referencia: '' };
const MARIA = { nome: 'Maria da Silva', telefone: '43999990000', observacao: 'Prefere sem cebola', enderecos: [FLORES, BREJO] };
const BAR = { nome: 'Bar 24 Horas', telefone: '4333330000', observacao: '', enderecos: [] };
const CLIENTES: Item[] = [{ id: 31, ...MARIA }, { id: 30, ...BAR }, { id: 29, nome: 'João Mariano', telefone: '11988887777', observacao: '', enderecos: [BREJO] }];
const AGUA = { id: 4, dia: '2026-11-30', total_centavos: 700, itens: [{ nome: 'Água mineral', unidades: 1 }] };
const PEDIDOS = [{ id: 9, dia: '2026-12-05', total_centavos: 123450, itens: [{ nome: 'X-bacon', unidades: 2 }, { nome: 'Refrigerante lata', unidades: 1 }] }, AGUA];
const REPETIDO = 'Já existe um cliente com esse telefone';

/** As the API does: a piece of the name, or of the phone when there are only digits and what goes between them. At most 20. */
const buscar = (todos: Item[], busca: string) => todos.filter(({ nome, telefone }) => {
  const algarismos = busca.replace(/[\s()+-]/g, '');
  return String(nome).toLowerCase().includes(busca.toLowerCase()) || (/^\d+$/.test(algarismos) && String(telefone).includes(algarismos));
}).slice(0, 20);
const test = base.extend<{ cadastro: Awaited<ReturnType<typeof simularLista>> }>({
  hasTouch: true,
  cadastro: async ({ context, api }, usar) => {
    for (const { id } of CLIENTES) api.respostas[`/api/clientes/${id}/pedidos`] = { json: id === 31 ? PEDIDOS : [] };
    await usar(await simularLista(context, 'clientes', CLIENTES, buscar));
  },
});
const abrir = (page: Page) => abrirPronta(page, '/clientes', ATENDENTE);
const busca = (page: Page) => page.getByLabel('Buscar por nome ou telefone');
const achados = (page: Page, frase: string) => expect(page.getByRole('heading', { level: 2 })).toHaveText(frase);
const telefone = (page: Page) => campo(page, 'Telefone com DDD');
const endereco = (page: Page, qual: number, nome: string) => janela(page).getByRole('group', { name: `Endereço ${qual}` }).getByLabel(nome, { exact: true });

for (const width of [1366, 1024]) {
  test(`em ${width} px, a lista, a janela e a busca vazia cumprem as regras do design, com um só botão verde em cada uma`, async ({ page, cadastro, api }) => {
    await page.setViewportSize({ width, height: 768 });
    await abrir(page);
    await conferirTela(page, page.locator('body'), ['Novo cliente']);
    if (width === 1366) await page.screenshot({ path: '../docs/telas/clientes.png', animations: 'disabled' });
    // The longest words that the API takes, with no connection and then with something wrong in the window.
    cadastro.itens = [{ ...CLIENTES[0]!, nome: 'X'.repeat(120), enderecos: [{ ...FLORES, logradouro: 'Y'.repeat(120) }] }];
    api.respostas['/api/clientes/31/pedidos'] = { json: [{ ...AGUA, itens: [{ nome: 'Z'.repeat(120), unidades: 1 }] }] };
    await page.reload();
    await botao(page, 'X'.repeat(120)).click();
    await expect(janela(page)).toContainText('ZZZ');
    cadastro.desvios.PUT = null;
    await salvarSemConexao(page);
    await conferirTela(page, janela(page), ['Salvar cliente']);
    await botao(janela(page), 'Pôr endereço').click();
    await salvar(page);
    await conferirTela(page, janela(page), ['Salvar cliente']);
    await fecharSemSalvar(page);
    await busca(page).fill('W'.repeat(120));
    await expect(botao(page, 'Cadastrar com esse nome')).toBeVisible();
    await conferirTela(page, page.locator('body'), ['Novo cliente']);
  });
}

test('sem busca a tela mostra os últimos cadastrados, com o telefone como se lê e o primeiro endereço, e a loja nova lê como começar', async ({ page, cadastro }) => {
  await abrir(page);
  await achados(page, 'Últimos cadastrados');
  await expect(page.getByRole('columnheader')).toHaveText(['Cliente', 'Telefone', 'Endereço']);
  await expect(linhas(page)).toHaveText(['Maria da Silva(43) 99999-0000Rua das Flores, 120, Centro', 'Bar 24 Horas(43) 3333-0000Sem endereço', 'João Mariano(11) 98888-7777Estrada do Brejo, s/n, Vila Nova']);
  cadastro.itens = [];
  await page.reload();
  await expect(page.getByText('Nenhum cliente no cadastro ainda. Toque em Novo cliente para cadastrar o primeiro.')).toBeVisible();
  await expect(botao(page, /^Cadastrar/)).toHaveCount(0);
});

test('a busca espera a pessoa parar de digitar, e uma resposta atrasada não troca a mais nova', async ({ page, cadastro }) => {
  await abrir(page);
  cadastro.buscas.length = 0;
  let responder = () => {};
  cadastro.desvios['GET ?busca=mar'] = new Promise((resolve) => { responder = () => resolve({ json: [CLIENTES[1]] }); });
  await busca(page).pressSequentially(' mar');
  await achados(page, 'Procurando…');
  await expect.poll(() => cadastro.buscas).toEqual(['mar']);
  await busca(page).pressSequentially('ia ');
  await achados(page, '2 clientes encontrados');
  responder();
  await page.waitForLoadState('networkidle');
  await expect(linhas(page)).toContainText(['Maria da Silva', 'João Mariano']);
  cadastro.itens = Array.from({ length: 25 }, (_, i) => ({ id: 200 + i, ...BAR }));
  for (const [digitado, frase] of [['bar', 'Os 20 mais novos. Digite mais para achar outro.'], ['', 'Últimos cadastrados']] as const) {
    await busca(page).fill(digitado);
    await achados(page, frase);
  }
  cadastro.itens = CLIENTES;
  // The "+" and the brackets reach the API as they were typed.
  await busca(page).fill('+(43) 3333');
  await achados(page, '1 cliente encontrado');
  expect(cadastro.buscas).toEqual(['mar', 'maria', 'bar', '', '+(43) 3333']);
});

test('a busca que falha diz isso sem apagar o que foi digitado, e tentar de novo procura o mesmo', async ({ page, cadastro }) => {
  cadastro.desvios.GET = null;
  await abrir(page);
  await expect(aviso(page)).toHaveText(`Não deu certo. ${SEM_CONEXAO}`);
  await busca(page).pressSequentially('joão');
  await expect.poll(() => cadastro.buscas.at(-1)).toBe('joão');
  await expect(busca(page)).toBeFocused();
  cadastro.desvios = {};
  await botao(page, 'Tentar de novo').press('Enter');
  await expect(titulo(page)).toBeFocused();
  await expect(linhas(page)).toContainText(['João Mariano']);
  await expect(busca(page)).toHaveValue('joão');
});

test('quem a busca não acha é cadastrado com o que foi digitado: letras no nome, números no telefone', async ({ page, cadastro }) => {
  await abrir(page);
  for (const [digitado, oferta, nome, numero] of [['Rita 2', 'Cadastrar com esse nome', 'Rita 2', ''], ['(43) 98888-1111', 'Cadastrar com esse telefone', '', '(43) 98888-1111']] as const) {
    await busca(page).fill(digitado);
    await achados(page, 'Ninguém encontrado');
    await botao(page, oferta).tap();
    await expect(campo(page, 'Nome')).toHaveValue(nome);
    await expect(telefone(page)).toHaveValue(numero);
    await expect(janela(page)).not.toContainText('Últimos pedidos');
    if (nome) await teclar(page, 'Escape');
  }
  await campo(page, 'Nome').fill('Rita');
  await salvar(page, 'Cadastro de Rita criado.');
  await expect(linhas(page)).toHaveText(['Rita(43) 98888-1111Sem endereço']);
  expect(cadastro.enviados).toEqual([['POST', { ...BAR, nome: 'Rita', telefone: '43988881111' }]]);
});

test('só com o teclado a pessoa cadastra um cliente com o telefone colado do WhatsApp, põe e tira endereços, e a API recebe o que ela escreveu', async ({ page, cadastro }) => {
  await abrir(page);
  await botao(page, 'Novo cliente').press('Enter');
  await teclar(page, ' Rita Lopes ', 'Tab', '\u202a+55 43 98888\u20111111\u202c', 'Tab', 'Troco para 50', 'Tab', 'Enter', ' Rua das Flores ', 'Tab', '120', 'Tab', 'Centro', 'Tab', 'Apto 31', 'Tab', 'Portão azul', 'Tab', 'Tab');
  // Each new address takes the focus, and when one is taken out it goes to the button that puts another.
  for (let qual = 2; qual <= 5; qual += 1) await teclar(page, 'Enter', `Rua ${qual}`, 'Tab', 's/n', 'Tab', 'Vila', 'Tab', 'Tab', 'Tab', 'Tab');
  await expect(botao(janela(page), 'Pôr endereço')).toBeDisabled();
  await expect(janela(page)).toContainText('Cabem até 5 endereços.');
  for (const qual of [2, 2, 3]) {
    await botao(janela(page), `Tirar endereço ${qual}`).press('Enter');
    await expect(botao(janela(page), 'Pôr endereço')).toBeFocused();
  }
  await endereco(page, 2, 'Bairro').press('Enter');
  await deuCerto(page, 'Cadastro de Rita Lopes criado.');
  await expect(linhas(page)).toHaveCount(4);
  await expect(botao(page, 'Novo cliente')).toBeFocused();
  expect(cadastro.enviados).toEqual([['POST', { nome: 'Rita Lopes', telefone: '43988881111', observacao: 'Troco para 50', enderecos: [FLORES, { ...BREJO, logradouro: 'Rua 4', bairro: 'Vila' }] }]]);
});

test('o que está errado aparece embaixo de cada campo antes de enviar, e o foco vai para o primeiro', async ({ page, cadastro }) => {
  await abrir(page);
  await botao(page, 'Novo cliente').click();
  await botao(janela(page), 'Pôr endereço').click();
  await expect(aviso(page)).toHaveCount(0);
  await conferirErros(page, [
    [campo(page, 'Nome'), 'Digite o nome.', ['', ' '], 'Rita'],
    [telefone(page), 'Digite o telefone com DDD, como (43) 99999-0000.', ['', '98888-1111', 'Rita'], '43 98888 1111'],
    [endereco(page, 1, 'Rua'), 'Digite a rua.', ['', ' '], 'Rua 1'],
    [endereco(page, 1, 'Número'), 'Digite o número, ou s/n.', ['', ' '], '10'],
    [endereco(page, 1, 'Bairro'), 'Digite o bairro.', ['', ' '], 'Centro'],
  ]);
  expect(cadastro.enviados).toEqual([]);
  await salvar(page, 'Cadastro de Rita criado.');
});

test('a janela de quem já é cliente mostra os últimos pedidos e manda o cadastro inteiro, e reaberta mostra o que foi salvo', async ({ page, cadastro, api }) => {
  await abrir(page);
  const responder = api.segurar('/api/clientes/31/pedidos');
  await page.getByText('Rua das Flores, 120, Centro').tap({ force: true });
  await expect(janela(page).getByText('Carregando os pedidos…')).toBeVisible();
  responder(null);
  await expect(aviso(page)).toHaveText(`Os pedidos não apareceram. ${SEM_CONEXAO}`);
  api.respostas['/api/clientes/31/pedidos'] = { json: PEDIDOS };
  await botao(janela(page), 'Tentar de novo').press('Enter');
  await expect(janela(page).getByRole('listitem')).toHaveText(['05/12/20262 X-bacon, 1 Refrigerante lataR$ 1.234,50', '30/11/20261 Água mineralR$ 7,00']);
  await expect(janela(page).getByRole('heading', { name: 'Últimos pedidos' })).toBeFocused();
  // Without touching anything, what was read is written back the same.
  await expect(telefone(page)).toHaveValue('(43) 99999-0000');
  await salvar(page, 'Cadastro de Maria da Silva alterado.');
  await botao(page, 'Maria da Silva').click();
  await endereco(page, 2, 'Referência').fill('Depois da ponte');
  await salvar(page);
  await expect(janela(page)).toHaveCount(0);
  await botao(page, 'Maria da Silva').click();
  await expect(endereco(page, 2, 'Referência')).toHaveValue('Depois da ponte');
  await teclar(page, 'Escape');
  await expect(botao(page, 'Maria da Silva')).toBeFocused();
  await botao(page, 'João Mariano').click();
  await expect(janela(page)).toContainText('Nenhum pedido ainda.');
  expect(cadastro.enviados).toEqual([['PUT /31', MARIA], ['PUT /31', { ...MARIA, enderecos: [FLORES, { ...BREJO, referencia: 'Depois da ponte' }] }]]);
});

test('o telefone repetido aparece embaixo do telefone, sem perder o que foi digitado, e sai quando ele muda', async ({ page, cadastro }) => {
  await abrir(page);
  cadastro.desvios.POST = recusa(409, REPETIDO);
  await botao(page, 'Novo cliente').click();
  await telefone(page).fill('43 3333-0000');
  for (const vez of [1, 2]) {
    await campo(page, 'Nome').fill('Rita');
    await teclar(page, 'Enter');
    await expect.poll(() => cadastro.enviados.length).toBe(vez);
    await expect(telefone(page)).toHaveAccessibleDescription(REPETIDO);
    await expect(telefone(page)).toBeFocused();
    await expect(aviso(page)).toHaveCount(1);
  }
  await expect(campo(page, 'Nome')).toHaveValue('Rita');
  await telefone(page).fill('43 3333-0001');
  await expect(aviso(page)).toHaveCount(0);
  await salvar(page);
  await expect(telefone(page)).toHaveAccessibleDescription(REPETIDO);
  // Someone else has just registered it: closing the window brings the list with who has the phone.
  cadastro.itens = [{ ...CLIENTES[1]!, id: 60, nome: 'Rui Alves' }];
  await fecharSemSalvar(page);
  await expect(linhas(page)).toContainText(['Rui Alves']);
});

test('sem conexão a janela diz que não foi salvo, e tentar de novo não cadastra duas vezes nem muda quem já tinha o telefone', async ({ page, cadastro }) => {
  await abrir(page);
  await busca(page).fill('maria');
  await achados(page, '2 clientes encontrados');
  await botao(page, 'Novo cliente').click();
  // The phone is of a client that this search does not show, with the same name. It is not what was sent, so it stays as it is.
  for (const [nome, valor] of Object.entries({ Nome: BAR.nome, Observação: 'Paga no Pix', 'Telefone com DDD': '43 3333-0000' })) await campo(page, nome).fill(valor);
  for (const desvio of [null, FORA_DO_AR]) {
    cadastro.desvios.POST = desvio;
    await salvarSemConexao(page);
  }
  cadastro.desvios.POST = recusa(409, REPETIDO);
  await salvar(page);
  await expect(telefone(page)).toHaveAccessibleDescription(REPETIDO);
  // This one was saved, and only its answer was lost. The person changes the name and the phone before trying again.
  cadastro.desvios.POST = 'gravou e caiu';
  await telefone(page).fill('+55 43 98888-1111');
  await salvarSemConexao(page);
  await campo(page, 'Nome').fill('Rita');
  await telefone(page).fill('43 98888-2222');
  await salvar(page, 'Cadastro de Rita criado.');
  expect(cadastro.enviados.map(([caminho]) => caminho)).toEqual([...Array(4).fill('POST'), 'PUT /104']);
  expect(cadastro.itens).toEqual([expect.objectContaining({ nome: 'Rita', telefone: '43988882222' }), ...CLIENTES]);
});

test('fechar com algo digitado pergunta antes, e o que se sabe de um cliente não fica no navegador nem no endereço', async ({ page, cadastro }) => {
  await page.addInitScript(() => {
    const [buscarNaRede, modos] = [window.fetch, [] as unknown[]];
    Object.assign(window, { modos, fetch: (onde: string, como?: RequestInit) => { modos.push(como?.cache); return buscarNaRede(onde, como); } });
  });
  await abrir(page);
  await botao(page, 'Maria da Silva').click();
  await endereco(page, 1, 'Complemento').fill('Fundos');
  await teclar(page, 'Escape');
  await expect(janela(page)).toContainText(PERGUNTA);
  await botao(janela(page), 'Continuar editando').tap();
  await expect(endereco(page, 1, 'Complemento')).toHaveValue('Fundos');
  // The browser offers later what was typed in a field that does not say "off": the search, three fields and five in each address.
  expect(await page.locator('input').evaluateAll((campos) => campos.map((cada) => cada.getAttribute('autocomplete')))).toEqual(Array(14).fill('off'));
  await salvar(page, 'Cadastro de Maria da Silva alterado.');
  await busca(page).fill('maria');
  await achados(page, '2 clientes encontrados');
  await expect(page).toHaveURL('/clientes');
  expect(await page.evaluate(() => [Object.keys(localStorage), sessionStorage.length, document.cookie, JSON.stringify(history.state).includes('aria')])).toEqual([['pdv-sessao'], 0, '', false]);
  expect(await guardada(page)).toEqual(ATENDENTE);
  expect(await page.evaluate('[...new Set(modos)]'), 'nenhuma resposta da API vai para o disco').toEqual(['no-store']);
  expect(cadastro.enviados).toHaveLength(1);
});
