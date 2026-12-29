import { expect, type Page } from '@playwright/test';
import { abrirPronta, botao, campo, conferirTela, deuCerto, fecharSemSalvar, janela, linhas, naoSalvou, salvar, segurar, simularLista, teclar, titulo, type Item } from './cadastro';
import { ABERTO, abrir as abrirCaixa, aReceber, AGORA, ler, pedido as aReceberDe, test as noCaixa, tocar } from './caixa';
import { abrir as abrirFila, firmar, PAGO, pedido, test as naFila, tocar as tocarNaFila } from './fila';
import { aviso, DONO, entrar, guardar, recusa, sair, SESSAO, test as base, TERMINOU, VENCIDA, type Resposta } from './simulacao';
import { abrir as abrirVenda, atencao, itens, pedir, produto, test as naVenda } from './venda';

const SUCO: Item = { ...produto(3, 'Suco', 1, 2200), custo_centavos: null, ncm: null };
const MARIA: Item = { id: 31, nome: 'Maria da Silva', telefone: '43999990000', observacao: '', enderecos: [{ logradouro: 'Rua das Flores', numero: '120', bairro: 'Centro', complemento: '', referencia: '' }] };
const [RUI, SENHA] = [{ Nome: 'Rui Alves', 'E-mail': 'rui@lanchonete.com.br' }, 'lanche na praça'];
const [CRIADO, SANGRIA] = ['Acesso de Rui Alves criado. Passe o e-mail e a senha para essa pessoa.', 'Tirar dinheiro do caixa (sangria)'];
const ATENDENTE: Resposta = { json: { ...SESSAO, perfil: 'atendente' } };

type Cadastro = Awaited<ReturnType<typeof simularLista>>;
const test = base.extend<Record<'produtos' | 'clientes' | 'pessoas', Cadastro>>({
  hasTouch: true,
  produtos: [async ({ context, api }, usar) => {
    Object.assign(api.respostas, {
      '/api/entrar': { json: DONO }, '/api/clientes/31/pedidos': { json: [] }, '/api/categorias': { json: [{ id: 1, nome: 'Bebidas', ordem: 1, controla_estoque: true }] }, '/api/estoque/movimentos': { json: [] }, '/api/estoque/entradas': { json: {} },
      '/api/estoque/saldos': { json: [{ produto_id: 3, nome: 'Suco', categoria_id: 1, unidade: 'un', saldo: 5000, estoque_minimo: 0, situacao: 'ok' }] }, '/api/loja': { json: { nome: 'Lanchonete da Praça', minutos_atraso: 15 } }, '/api/loja/backup': { json: null },
    });
    await usar(await simularLista(context, 'produtos', [SUCO, { ...produto(40, 'Pão', 1, 100) }]));
  }, { auto: true }],
  clientes: [async ({ context }, usar) => usar(await simularLista(context, 'clientes', [MARIA], (todos, busca) => todos.filter(({ nome, telefone }) => String(nome).includes(busca) || telefone === busca.replace(/\D/g, '')))), { auto: true }],
  pessoas: [async ({ context }, usar) => usar(await simularLista(context, 'usuarios', [], (todos) => todos.map(({ senha: _, ...pessoa }) => pessoa))), { auto: true }],
});
/** Someone else changes the record in another device. */
const mudarFora = (lista: Cadastro, campos: object) => { lista.itens = lista.itens.map((item, i) => (i ? item : { ...item, ...campos })); };
const irPara = (page: Page, tela: string) => page.getByRole('link', { name: tela, exact: true }).click().then(() => expect(titulo(page)).toHaveText(tela));
const abrirCom = async (page: Page, nome: string, campos: Record<string, string>) => { await botao(page, nome).tap(); for (const [qual, valor] of Object.entries(campos)) await campo(page, qual).fill(valor); };
const novaPessoa = (page: Page) => abrirCom(page, 'Nova pessoa', { ...RUI, 'Senha inicial': SENHA }).then(() => janela(page).getByRole('radio', { name: 'Atendente' }).tap());
/** The back button asks, in the window itself. */
const voltarPergunta = async (page: Page) => {
  await page.evaluate(() => history.back());
  await expect(aviso(page).filter({ hasText: 'O que você digitou ainda não foi salvo. Quer sair desta tela assim mesmo?' })).toBeVisible();
  await expect(botao(janela(page), 'Continuar editando')).toBeFocused();
};
const noNavegador = (page: Page) => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state, document.cookie, location.href]));

test('voltar com uma janela preenchida pergunta nela mesma, e só sai quem confirma; sem nada digitado, volta calado', async ({ page }) => {
  await abrirPronta(page, '/clientes', DONO);
  await irPara(page, 'Produtos');
  await botao(page, 'Suco').tap();
  await page.evaluate(() => history.back());
  await expect(titulo(page)).toHaveText('Clientes');
  await irPara(page, 'Produtos');
  await abrirCom(page, 'Suco', { 'Preço (R$)': '25' });
  for (const resposta of ['Continuar editando', 'Sair sem salvar']) {
    await voltarPergunta(page);
    await conferirTela(page, janela(page), ['Salvar produto']);
    await botao(janela(page), resposta).tap();
    if (resposta === 'Continuar editando') await expect(page.locator('input:focus')).toHaveValue('25');
  }
  await expect(titulo(page)).toHaveText('Clientes');
});

test('recarregar com uma janela preenchida pergunta, e quem fica encontra o que digitou; sem nada digitado, recarrega calado', async ({ page }) => {
  const perguntas: string[] = [];
  page.on('dialog', (dialogo) => { perguntas.push(dialogo.type()); void dialogo.dismiss(); });
  await abrirPronta(page, '/clientes', DONO);
  await botao(page, 'Maria da Silva').tap();
  await page.reload();
  expect(perguntas).toEqual([]);
  await abrirCom(page, 'Maria da Silva', { Observação: 'Paga no Pix' });
  await page.evaluate(() => { location.reload(); });
  await expect.poll(() => perguntas).toEqual(['beforeunload']);
  await expect(campo(page, 'Observação')).toHaveValue('Paga no Pix');
  await fecharSemSalvar(page);
});

for (const [caminho, abre, campos, chamada, certo, passo] of [
  ['/produtos', 'Suco', { 'Preço (R$)': '25,00' }, '', 'Suco alterado.', ''],
  ['/produtos', 'Nova categoria', { Nome: 'Doces' }, '/api/categorias', undefined, 'Sim'],
  ['/clientes', 'Maria da Silva', { Observação: 'Paga no Pix' }, '', 'Cadastro de Maria da Silva alterado.', ''],
  ['/estoque', 'Suco', { 'Quanto entrou (un)': '4321' }, '/api/estoque/entradas', 'Entrada de 4321 un em Suco.', 'Entrada'],
  ['/loja', 'Editar loja', { 'Nome da loja': 'Lanches do Davi' }, '/api/loja', 'Dados da loja alterados.', ''],
  ['/loja', 'Nova pessoa', { ...RUI, 'Senha inicial': SENHA }, '', CRIADO, 'Atendente'],
] as const) {
  test(`a sessão que vence ao salvar em ${caminho}, "${abre}", devolve a janela preenchida à mesma pessoa e na mesma aba, e nunca a outra`, async ({ page, context, api, produtos, clientes, pessoas }) => {
    const outraAba = await context.newPage();
    await page.bringToFront(); // behind the other tab, each touch takes seconds
    const antes = api.respostas[chamada]!;
    for (const nome of [DONO.nome, 'Bia Lima']) {
      await abrirPronta(page, caminho, DONO);
      await botao(page, abre).tap();
      if (passo) await janela(page).getByRole(passo === 'Entrada' ? 'button' : 'radio', { name: passo, exact: true }).tap();
      for (const [qual, valor] of Object.entries(campos)) await campo(page, qual).fill(valor);
      for (const lista of [produtos, clientes, pessoas]) lista.desvios = { PUT: VENCIDA, POST: VENCIDA };
      api.respostas[chamada] = VENCIDA;
      await salvar(page);
      await expect(aviso(page)).toHaveText(TERMINOU);
      for (const valor of Object.values(campos)) expect(await noNavegador(page)).not.toContain(valor);
      for (const lista of [produtos, clientes, pessoas]) lista.desvios = {};
      Object.assign(api.respostas, { [chamada]: antes, '/api/entrar': { json: { ...DONO, nome } } });
      await outraAba.goto(caminho);
      await page.bringToFront();
      await entrar(page);
      for (const aba of [page, outraAba]) await expect(botao(aba, abre)).toBeVisible();
      await expect(janela(outraAba)).toHaveCount(0);
      if (nome !== DONO.nome) return expect(janela(page)).toHaveCount(0);
      for (const [qual, valor] of Object.entries(campos)) await expect(campo(page, qual)).toHaveValue(qual === 'Senha inicial' ? '' : valor);
      await expect(aviso(page)).toHaveText(`Não deu certo. A sua sessão terminou antes de salvar. Confira e salve de novo.${abre === 'Nova pessoa' ? ' A senha não fica guardada: digite de novo.' : ''}`);
      if (abre === 'Nova pessoa') await campo(page, 'Senha inicial').fill(SENHA);
      await salvar(page, certo);
      await expect(janela(page)).toHaveCount(0);
    }
  });
}

test('o que já foi salvo não volta como se não tivesse sido, mesmo que a sessão vença antes de a lista chegar', async ({ page, pessoas }) => {
  await abrirPronta(page, '/loja', DONO);
  await novaPessoa(page);
  pessoas.desvios.GET = VENCIDA;
  await salvar(page);
  await expect(aviso(page)).toHaveText(TERMINOU);
  pessoas.desvios = {};
  await entrar(page);
  await expect(botao(page, 'Rui Alves')).toBeVisible();
  await expect(janela(page)).toHaveCount(0);
});

test('um produto que outra pessoa mudou não é desfeito calado: a janela diz campo por campo o que mudou e deixa escolher', async ({ page, produtos }) => {
  await abrirPronta(page, '/produtos', DONO);
  await abrirCom(page, 'Suco', { Nome: 'Suco de uva' });
  mudarFora(produtos, { preco_centavos: 2400, vendavel: false, categoria_id: null, remocoes: ['sem gelo'], adicionais: [{ nome: 'Pão extra', preco_centavos: 300, ingrediente_id: 40, quantidade: 1000 }] });
  await salvar(page);
  await expect(aviso(page)).toHaveText('Outra pessoa mudou este cadastro depois que você abriu a janela. Nada foi salvo ainda.');
  await expect(janela(page).getByRole('listitem')).toHaveText(['Categoria: era Bebidas, agora Sem categoria', 'Preço: era R$ 22,00, agora R$ 24,00', 'Observações prontas: era vazio, agora sem gelo', 'Aparece na venda: era sim, agora não', 'Adicionais: era vazio, agora Pão extra por R$ 3,00, gasta 1 un de Pão']);
  for (const width of [1024, 1366]) await page.setViewportSize({ width, height: 768 }).then(() => conferirTela(page, janela(page), ['Ficar com o de agora']));
  await botao(janela(page), 'Ficar com o de agora').tap();
  await expect(campo(page, 'Nome').first()).toHaveValue('Suco de uva'); // what this person typed is still to be saved
  await expect(campo(page, 'Preço (R$)').first()).toHaveValue('24,00');
  await campo(page, 'Preço (R$)').first().fill('25');
  mudarFora(produtos, { preco_centavos: 2600, ncm: '20098990' }); // and once more, in between
  await salvar(page);
  await expect(janela(page).getByRole('listitem')).toHaveText(['Preço: era R$ 24,00, agora R$ 26,00, e o seu é R$ 25,00']);
  expect(produtos.enviados).toEqual([]);
  await botao(janela(page), 'Gravar o meu').tap();
  await deuCerto(page, 'Suco de uva alterado.');
  expect(produtos.enviados).toEqual([['PUT /3', expect.objectContaining({ nome: 'Suco de uva', preco_centavos: 2500, vendavel: false, remocoes: ['sem gelo'], ncm: '20098990' })]]); // the tax code is in no window, and stays as the other left it
});

test('fechar depois do aviso traz a lista de agora, a própria gravação sem resposta não conta como de outra pessoa, e sem conferir nada é gravado', async ({ page, produtos }) => {
  await abrirPronta(page, '/produtos', DONO);
  await botao(page, 'Suco').tap();
  mudarFora(produtos, { preco_centavos: 2400 });
  await salvar(page);
  await botao(janela(page), 'Fechar').tap();
  await expect(linhas(page).first()).toContainText('R$ 24,00');
  await abrirCom(page, 'Suco', { 'Preço (R$)': '25' });
  for (const desvios of [{ PUT: 'gravou e caiu' }, { GET: null }] as const) {
    produtos.desvios = desvios;
    await salvar(page).then(() => naoSalvou(page));
    await campo(page, 'Preço (R$)').fill('26');
    expect(produtos.enviados).toHaveLength(1);
  }
  produtos.desvios = {};
  await salvar(page, 'Suco alterado.');
});

test('um cliente que outra pessoa mudou também pergunta, mesmo com outro telefone, e quem não dá mais para achar não é gravado', async ({ page, clientes }) => {
  await abrirPronta(page, '/clientes', DONO);
  await abrirCom(page, 'Maria da Silva', { Observação: 'Paga no Pix' });
  mudarFora(clientes, { telefone: '43988887777', enderecos: [] });
  await salvar(page);
  await expect(janela(page).getByRole('listitem')).toHaveText(['Telefone: era (43) 99999-0000, agora (43) 98888-7777', 'Endereços: era Rua das Flores, 120, Centro, agora vazio']);
  await botao(janela(page), 'Ficar com o de agora').tap();
  await salvar(page, 'Cadastro de Maria da Silva alterado.');
  await botao(page, 'Maria da Silva').tap();
  mudarFora(clientes, { nome: 'Mariana', telefone: '43988886666' });
  await salvar(page);
  await expect(aviso(page)).toHaveText('Não deu certo. Outra pessoa mudou o nome e o telefone deste cliente. Feche a janela e busque de novo antes de mudar.');
  expect(clientes.enviados).toEqual([['PUT /31', { nome: 'Maria da Silva', telefone: '43988887777', observacao: 'Paga no Pix', enderecos: [] }]]);
});

test('trocar o nome e o telefone de um cliente e ficar sem resposta não é dado como mudança de outra pessoa', async ({ page, clientes }) => {
  await abrirPronta(page, '/clientes', DONO);
  await abrirCom(page, 'Maria da Silva', { Nome: 'Mariana', 'Telefone com DDD': '43988887777' });
  clientes.desvios.PUT = 'gravou e caiu';
  await salvar(page).then(() => naoSalvou(page));
  await campo(page, 'Telefone com DDD').fill('43988886666'); // and corrected before trying again
  clientes.desvios = {};
  await salvar(page, 'Cadastro de Mariana alterado.');
  expect(clientes.itens[0]).toMatchObject({ nome: 'Mariana', telefone: '43988886666' });
});

noCaixa.describe('no caixa', () => {
  /** What another device does in the store, and the time until this one asks. */
  const passar = async (page: Page, loja: object, mudou: object = {}) => { Object.assign(loja, mudou); await page.clock.runFor(5000); };
  noCaixa.beforeEach(async ({ page, api, loja: _ }) => {
    api.respostas['/api/entrar'] = ATENDENTE;
    await page.clock.install({ time: AGORA });
    await abrirCaixa(page);
  });

  noCaixa('os pedidos a receber chegam e saem sozinhos, sem piscar, sem tirar o foco nem a janela de ninguém, e sem resposta a tela diz que parou', async ({ page, loja }) => {
    const [antiga, receber48] = [await aReceber(page).first().elementHandle(), botao(page, 'Receber pedido 48')];
    await receber48.focus();
    await passar(page, loja, { pedidos: [loja.pedidos[0], loja.pedidos[2], aReceberDe(490, 49, 900, 1)] });
    await expect(aReceber(page)).toHaveText([/^Pedido 9/, /^Pedido 48/, /^Pedido 49/]);
    await expect(receber48).toBeFocused();
    await expect(receber48).toHaveCSS('pointer-events', 'none'); // the finger on its way was meant for the one that left
    expect(await antiga!.evaluate((el) => el.isConnected), 'a linha é a mesma').toBe(true);
    await passar(page, loja);
    await tocar(page, SANGRIA);
    await campo(page, 'Motivo').fill('gás');
    await passar(page, loja, { pedidos: [], desvios: { 'pedidos/a-receber': null } });
    await expect(page.getByText('Esta tela está parada há menos de 1 min: o sistema não responde. Ela volta a andar sozinha.')).toBeAttached();
    await expect(page.locator('main').getByText('Pedido 49')).toBeAttached();
    await passar(page, loja, { desvios: {} });
    await expect(page.getByText('Nenhum pedido a receber.')).toBeAttached();
    await expect(page.locator(':focus')).toHaveValue('gás');
  });

  noCaixa('o caixa que outro aparelho troca enquanto a pessoa conta não recebe a contagem do anterior', async ({ page, loja }) => {
    await tocar(page, ['Fechar caixa', '5', '00', 'Continuar com R$ 5,00']);
    await passar(page, loja, { caixa: { ...ABERTO, id: 8 } });
    await tocar(page, 'Fechar caixa com R$ 5,00');
    await expect.poll(() => loja.enviados).toEqual([['caixa/fechar', { caixa_id: 7, contado_centavos: 500 }]]);
  });

  noCaixa('o caixa que outro aparelho abre não troca a janela debaixo do dedo nem apaga o valor, e diz quem abriu; e o troco é dito mesmo que a tela pare logo depois', async ({ page, loja }) => {
    await passar(page, loja, { caixa: null });
    await tocar(page, ['Receber pedido 48', '5', '00']);
    await passar(page, loja, { caixa: ABERTO });
    await ler(page, { valores: { 'Dinheiro na gaveta': 'R$ 5,00' } });
    await expect(botao(janela(page), 'Pix')).toHaveCount(0);
    await tocar(page, 'Abrir caixa com R$ 5,00', { certo: 'Caixa aberto por Ana Souza, com R$ 100,00 na gaveta. Agora receba o pagamento.' });
    loja.desvios['pedidos/a-receber'] = null;
    await tocar(page, ['Dinheiro com troco', 'R$ 60,00', 'Concluir'], { certo: 'Pedido 48 recebido. Troco de R$ 9,00. Esta tela está parada há menos de 1 min: o sistema não responde. Ela volta a andar sozinha.' });
  });

  noCaixa('as janelas do dinheiro também perguntam antes de perder o que foi digitado', async ({ page, loja }) => {
    for (const tela of ['Clientes', 'Caixa']) await irPara(page, tela);
    for (const toques of [[SANGRIA, '5'], ['Fechar caixa', '5'], ['Receber pedido 48', 'Dinheiro com troco', 'R$ 60,00'], ['Receber pedido 48', 'Dividir', '5'], ['Abrir caixa', '5']]) {
      await passar(page, loja, toques[0] === 'Abrir caixa' ? { caixa: null } : {});
      await tocar(page, toques);
      await voltarPergunta(page);
      await tocar(page, ['Continuar editando', 'Fechar']);
    }
  });

  for (const [abre, valor] of [['Fechar caixa', 'Contado na gaveta'], ['Abrir caixa', 'Dinheiro na gaveta'], [SANGRIA, 'Valor']] as const) {
    noCaixa(`a sessão que vence sozinha com "${abre}" aberta devolve o que já estava digitado`, async ({ page, loja }) => {
      if (abre === 'Abrir caixa') await passar(page, loja, { caixa: null });
      await tocar(page, [abre, '5', '00']);
      await passar(page, loja, { desvios: { caixa: VENCIDA } });
      await expect(aviso(page)).toHaveText(TERMINOU);
      loja.desvios = {};
      await entrar(page);
      await ler(page, { valores: { [valor]: 'R$ 5,00' } });
    });
  }

  noCaixa('sair com uma sangria sem resposta avisa que ela será esquecida, e num caixa novo ela diz de quando era', async ({ page, loja }) => {
    const DE_ANTES = 'Não sabemos se a sangria de R$ 5,00, de 28/12/2026 19:30, entrou.';
    await page.clock.setFixedTime(AGORA);
    await tocar(page, [SANGRIA, '5', '00']);
    await campo(page, 'Motivo').fill('gás');
    loja.desvios['caixa/movimentos'] = null;
    await tocar(page, ['Tirar R$ 5,00 do caixa'], { duvida: 'Não sabemos se a sangria de R$ 5,00 entrou.' });
    await tocar(page, 'Fechar');
    await sair(page).tap();
    await expect(janela(page)).toContainText(`${DE_ANTES} Se você sair, este aparelho esquece o que foi enviado. Para saber, abra o Caixa e toque em Tentar de novo antes de sair.`);
    await page.clock.setFixedTime(AGORA.getTime() + 86_400_000);
    Object.assign(loja, { caixa: { ...ABERTO, id: 8 }, desvios: {} });
    await page.reload();
    await ler(page, { duvida: DE_ANTES, porque: 'Toque em Tentar de novo.' });
    loja.desvios['caixa/movimentos'] = recusa(409, 'O caixa está fechado, e nada foi gravado.');
    await tocar(page, 'Tentar de novo', { errado: 'O caixa está fechado, e nada foi gravado.' });
    loja.desvios['caixa/movimentos'] = null;
    await tocar(page, 'Tirar R$ 5,00 do caixa', { duvida: 'Não sabemos se a sangria de R$ 5,00 entrou.' }); // this send is of today
    loja.desvios = {};
    await tocar(page, 'Tentar de novo', { certo: 'Sangria registrada: R$ 5,00.' });
    expect(loja.enviados[1]).toEqual(loja.enviados[0]);
    await sair(page).tap(); // answered, there is nothing to say
    await expect(page).toHaveURL('/entrar');
  });
});

test('o relatório de hoje se atualiza sozinho, sem piscar nem perder o foco, e vira o dia à meia-noite; o de um dia que passou não fica perguntando', async ({ page, api }) => {
  const responder = (vendido_centavos: number): Resposta => ({ json: {
    resumo: { pedidos: 1, vendido_centavos, medio_centavos: 0, a_receber_centavos: 0, cancelado_centavos: 0, taxas_de_entrega_centavos: 0 }, recebido: { recebido_centavos: 0, devolvido_centavos: 0, ficou_centavos: 0 },
    formas: [], tipos: [], horas: [], produtos: [{ produto_id: 3, nome: 'Suco', unidades: 1, vendido_centavos }], adicionais: [], ganho: null, sem_custo: [], perdas: [], cancelamentos: [],
  } });
  const perguntas = () => api.pedidos.map((cada) => new URL(cada.url())).filter(({ pathname }) => pathname === '/api/relatorios').map(({ search }) => search.slice(-10));
  const vendeu = (valor: string) => expect(page.locator('dl > div').first()).toHaveText(`Vendido${valor}`);
  api.respostas['/api/relatorios'] = responder(1000);
  await page.clock.install({ time: new Date('2026-12-29T02:50:00Z') }); // ten to midnight in Brasília
  await abrirPronta(page, '/relatorios', DONO);
  await page.getByRole('radio', { name: 'Maior valor' }).check();
  for (const [resposta, vendido, paradas] of [[responder(2000), 'R$ 20,00', 0], [null, 'R$ 20,00', 1], [responder(3000), 'R$ 30,00', 0]] as const) {
    api.respostas['/api/relatorios'] = resposta;
    await page.clock.runFor(30_000);
    await vendeu(vendido);
    await expect(page.getByText('Esta tela está parada há')).toHaveCount(paradas);
    await expect(page.locator(':focus:checked')).toHaveAccessibleName('Maior valor');
  }
  expect(perguntas()).not.toContain('2026-12-29');
  await page.clock.runFor(8 * 60_000);
  // This clock also runs the 15 seconds that a call waits for its answer: a jump over midnight would give the question up before it leaves. In short steps, the network keeps up.
  await expect.poll(async () => { await page.clock.runFor(5_000); return perguntas(); }, { intervals: [200] }).toContain('2026-12-29');
  await expect(page.getByText('Dia 29/12/2026')).toBeVisible();
  api.respostas['/api/relatorios'] = responder(4000); // another value: what is on the screen is the answer of "Ontem", and not the one of before
  await page.getByRole('radio', { name: 'Ontem' }).click();
  await vendeu('R$ 40,00');
  const antes = perguntas().length;
  await page.clock.runFor(5 * 60_000);
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); return fetch('/api/eu').catch(() => {}); });
  expect(perguntas()).toHaveLength(antes);
});

naFila('quando a lista muda sozinha, o toque que já vinha não abre o pedido vizinho', async ({ page, loja }) => {
  await abrirFila(page);
  await firmar(page, botao(page, /^Pedido 42 /));
  loja.pedidos = [...loja.pedidos, pedido(50, 40)];
  await page.clock.runFor(2700);
  await expect(botao(page, /^Pedido 50 /)).toBeVisible();
  for (const eventos of ['none', 'auto']) {
    await expect(botao(page, /^Pedido 42 /)).toHaveCSS('pointer-events', eventos);
    await page.clock.runFor(300);
  }
});

naFila('o dono que cancela um pedido pago há pouco em outro aparelho lê o que devolver antes de confirmar, e o motivo digitado não se perde sem aviso', async ({ page, loja }) => {
  await abrirFila(page, '/estoque', 'dono');
  await irPara(page, 'Fila');
  await (await firmar(page, botao(page, /^Pedido 48 /))).tap();
  await tocarNaFila(page, 'Cancelar pedido 48');
  await expect(janela(page).locator('li').last()).toHaveText('Nos dois casos, não há dinheiro a devolver.');
  await campo(page, 'Motivo do cancelamento').fill('Veio errado');
  await voltarPergunta(page);
  await tocarNaFila(page, 'Continuar editando');
  await janela(page).getByRole('radio', { name: 'Não foi feito' }).check();
  Object.assign(loja.pedidos[0]!, PAGO);
  await tocarNaFila(page, 'Cancelar pedido 48', { errado: 'O pagamento do pedido 48 mudou agora em outro aparelho, e ele não foi cancelado. Veja o que devolver e cancele de novo.' });
  await expect(janela(page).locator('li').last()).toContainText('devolva ao cliente R$ 51,00 em Pix');
  expect(loja.enviados).toEqual([]);
  await tocarNaFila(page, 'Cancelar pedido 48', { certo: 'Pedido 48 cancelado. O que ele tirou do estoque voltou. Devolva ao cliente R$ 51,00 em Pix.' });
});

naVenda.describe('na venda', () => {
  const cliente = (page: Page, digitado: string) => page.getByRole('textbox', { name: /^Cliente/ }).fill(digitado);
  naVenda.beforeEach(async ({ context, page, api, balcao: _ }) => {
    Object.assign(api.respostas, { '/api/clientes/31/pedidos': { json: [] }, '/api/entrar': ATENDENTE });
    await simularLista(context, 'clientes', [MARIA]);
    await page.clock.install({ time: AGORA });
    await abrirVenda(page);
    await pedir(page, 'X-bacon');
  });

  naVenda('com a janela do endereço ou a do cliente novo aberta, o leitor não escreve no campo nem põe produto no pedido por trás; e a sessão que vence devolve o endereço pela metade', async ({ page, context, loja }) => {
    await page.getByRole('radio', { name: 'Entrega' }).check();
    for (const [digitado, abre, qual] of [['Rita', 'Cadastrar com esse nome', 'Nome'], ['Maria', 'Trocar endereço', 'Rua']] as const) {
      await cliente(page, digitado);
      if (qual === 'Rua') await page.getByRole('region', { name: 'Clientes' }).getByRole('listitem').getByRole('button').tap();
      await tocar(page, abre);
      await campo(page, qual).fill('das Flores');
      await page.clock.pauseAt(new Date(Date.now() + 10 ** 10)); // with the clock still, the digits come as fast as the ones of a reader
      await teclar(page, '2000000000015', 'Enter');
      await page.clock.resume();
      await expect(campo(page, qual)).toHaveValue('das Flores');
      await expect(page.locator('aside')).toContainText('Receber R$ 22,00');
      if (qual === 'Nome') await fecharSemSalvar(page);
    }
    loja.desvios.fila = VENCIDA;
    await expect(aviso(page)).toHaveText(TERMINOU);
    expect(await noNavegador(page)).not.toContain('das Flores');
    loja.desvios = {};
    await entrar(page);
    await expect(campo(page, 'Rua')).toHaveValue('das Flores');
    await expect(page.locator('aside')).toContainText('X-bacon');
    await context.newPage().then((outra) => outra.goto('/nada').then(() => guardar(outra, 'null'))); // who leaves, here or in another tab, leaves nothing
    await entrar(page);
    await expect(page.getByText('O pedido está vazio.')).toBeVisible();
    await expect(janela(page)).toHaveCount(0);
  });

  naVenda('o pedido registrado que outro aparelho cancelou não é dado como enviado para a cozinha, nem ao receber', async ({ page, loja }) => {
    for (const [numero, toques] of [[48, ['Receber depois']], [49, ['Receber R$ 22,00', 'Pix']]] as const) {
      if (numero === 49) await pedir(page, 'X-bacon');
      loja.desvios[`pedidos/${numero}0/pagamento`] = null;
      await tocar(page, ['Receber R$ 22,00', 'Pix', 'Fechar']);
      Object.assign(loja, { desvios: {}, enviados: [], pedidos: loja.pedidos.map((cada) => ({ ...cada, preparo: 'cancelado' })) });
      await tocar(page, toques);
      await atencao(page, `O pedido ${numero} foi cancelado em outro aparelho: não está na cozinha, e não há o que receber.`);
      await expect(itens(page)).toHaveCount(0);
      expect(loja.enviados).toEqual([]);
    }
  });
});

test('com o servidor mudo, a espera acaba, a janela volta a responder, e o que pode ter sido gravado não é cadastrado duas vezes', async ({ page, produtos }) => {
  await page.addInitScript('const cronometrar = AbortSignal.timeout.bind(AbortSignal); AbortSignal.timeout = (prazo) => cronometrar(prazo / 10);'); // a second and a half, and not fifteen
  await abrirPronta(page, '/produtos', DONO);
  await abrirCom(page, 'Novo produto', { Nome: 'Mate', 'Preço (R$)': '5' });
  await janela(page).getByRole('radio', { name: 'Bebidas' }).tap();
  segurar(produtos.desvios, 'POST');
  await salvar(page);
  await expect(botao(janela(page), 'Salvando…')).toBeVisible();
  await naoSalvou(page);
  Object.assign(produtos, { desvios: {}, itens: [...produtos.itens, { ...SUCO, id: 90, nome: 'Mate' }] }); // it had got there
  await salvar(page, 'Mate cadastrado.');
  expect(produtos.enviados.map(([qual]) => qual)).toEqual(['POST', 'PUT /90']);
});

test('a senha inicial não fica na memória depois de a janela fechar, nem se a resposta se perdeu', async ({ page, pessoas }) => {
  /** Looks for the password in what React keeps for the screen that is there now. What it keeps of the drawing before goes away with the next one. */
  const temSenha = () => page.evaluate((senha) => {
    const vistos = new Set<unknown>();
    const olhar = (valor: unknown): boolean => (typeof valor === 'string' ? valor.includes(senha) : typeof valor === 'object' && valor !== null && !(valor instanceof Node) && !vistos.has(valor) && Boolean(vistos.add(valor))
      && Object.entries(valor).some(([chave, dentro]) => /^(child|sibling|memoized\w+|next|current|dados|valores|todos|senha|\d+)$/.test(chave) && olhar(dentro)));
    return olhar(Object.entries(document.querySelector('#raiz')!).find(([chave]) => chave.startsWith('__reactContainer'))![1].stateNode.current);
  }, SENHA);
  await abrirPronta(page, '/loja', DONO);
  for (const salvou of [false, true]) {
    await novaPessoa(page);
    pessoas.desvios.POST = salvou ? 'gravou e caiu' : null;
    await salvar(page).then(() => naoSalvou(page));
    expect(await temSenha()).toBe(true);
    pessoas.desvios = {};
    await (salvou ? salvar(page, CRIADO) : fecharSemSalvar(page));
    await expect(botao(page, 'Nova pessoa')).toBeVisible();
    expect(await temSenha()).toBe(false);
  }
});
