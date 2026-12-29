import { expect, type Page } from '@playwright/test';
import { botao, campo, conferirTela, janela, linhas, segurar, SEM_CONEXAO, teclar, titulo } from './cadastro';
import { abrir, assentar, CANCELADO, DIVIDIDO, ENTREGA, firmar, FRASES, irPara, type Loja, PAGO, pedido, SENHA_DO_DONO, test, tocar } from './fila';
import { FORA_DO_AR, guardar, recusa } from './simulacao';

const POR_ORDEM = ['Pedido 45Sem nomeBalcão11 minPronto', 'Pedido 42Maria LimaEntrega19 minAtrasadoA receber', 'Pedido 48João · Mesa 4Balcão8 minPreparandoA receber', 'Pedido 47CaioRetirada3 minPreparando'];
const linha = (page: Page, numero: number) => botao(page, new RegExp(`^Pedido ${numero} `));
const abriu = (page: Page, numero: number) => expect(janela(page).getByRole('heading', { level: 2 })).toHaveText(`Pedido ${numero}`);
const abrirPedido = async (page: Page, numero: number) => {
  await (await firmar(page, linha(page, numero))).tap();
  await abriu(page, numero);
  await expect(janela(page).getByText('Total')).toBeVisible();
};
const acoes = (page: Page) => janela(page).getByRole('button').filter({ hasNotText: 'Fechar' });
const passar = (page: Page, segundos: number) => page.clock.runFor(segundos * 1000);
const preencher = async (page: Page, motivo: string, feito: string, senha?: string) => {
  await campo(page, 'Motivo do cancelamento').fill(motivo);
  await (await firmar(page, janela(page).getByRole('radio', { name: feito }))).check();
  if (senha) await campo(page, 'Senha do dono').fill(senha);
};

for (const width of [1366, 1024]) {
  test(`em ${width} px, a fila com 20 pedidos, cada passo do pedido e o dia cumprem as regras do design, com no máximo um botão verde`, async ({ page, loja }) => {
    const conferir = (...verdes: string[]) => conferirTela(page, page.locator('body'), verdes);
    await page.setViewportSize({ width, height: 768 });
    await page.clock.resume(); // the check of accessibility waits by the clock of the page
    loja.pedidos.push(...Array.from({ length: 16 }, (_, i) => pedido(20 + i, 18 - i, { nome: ['Ana', 'Beto', 'Condomínio Residencial Jardim das Flores do Campo'][i % 3], ...(i % 2 && PAGO) })), pedido(12, 90, { ...CANCELADO, ...PAGO }));
    await abrir(page);
    await expect(linhas(page)).toHaveCount(20);
    await conferir('Pronto');
    if (width === 1366) await page.screenshot({ path: '../docs/telas/fila.png', animations: 'disabled' });
    loja.pedidos[2]!.itens = Array.from({ length: 12 }, () => ENTREGA.itens).flat(); // the window scrolls, and the total and the buttons stay in sight
    await abrirPedido(page, 42);
    for (const [nome, altura] of [['Cancelar pedido 42', '48px'], ['Pronto', '64px'], ['Entregue', '64px'], ['Receber R$ 51,00', '64px']] as const) {
      await expect(botao(janela(page), nome)).toBeInViewport({ ratio: 1 });
      await expect(botao(janela(page), nome)).toHaveCSS('height', altura);
    }
    if (width === 1366) await page.screenshot({ path: '../docs/telas/fila-pedido.png', animations: 'disabled' }); // before the list scrolls: what is drawn again then is not always equal
    await conferir('Pronto', 'Receber R$ 51,00');
    await tocar(page, 'Entregue');
    await conferir('Pronto', 'Receber R$ 51,00');
    await tocar(page, 'Fechar');
    await abrirPedido(page, 47);
    await conferir('Pronto', 'Pronto');
    await tocar(page, ['Cancelar pedido 47', 'Cancelar pedido 47']);
    await preencher(page, 'Cliente desistiu', 'Não foi feito', 'outra');
    await tocar(page, 'Cancelar pedido 47', { errado: FRASES.senhaErrada });
    await expect(botao(janela(page), 'Cancelar pedido 47')).toBeInViewport({ ratio: 1 });
    await conferir('Pronto');
    await tocar(page, 'Fechar');
    const rolagem = () => page.locator('main .overflow-y-auto').first().evaluate((el) => el.scrollTop); // whoever is at the end of the list is not taken to the top, neither when the window closes nor when the row goes away
    await expect(linha(page, 47)).toBeFocused();
    expect(await rolagem()).toBeGreaterThan(300);
    loja.pedidos.splice(3, 1);
    await expect(titulo(page)).toBeFocused();
    expect(await rolagem()).toBeGreaterThan(300);
    await page.getByRole('radio', { name: 'Hoje' }).check();
    await expect(linhas(page)).toHaveCount(20);
    loja.desvios = { 'GET pedidos': null };
    await passar(page, 30);
    await expect(page.getByText('A lista está parada')).toBeVisible(); // the notice keeps the rules too
    await conferir('Pronto');
  });
}

test('os pedidos abertos aparecem na ordem da API, e a cada 3 segundos a fila anda sem mexer no foco nem na janela aberta, para com a aba escondida e volta na hora', async ({ page, loja }) => {
  await abrir(page);
  await expect(linhas(page)).toHaveText(POR_ORDEM);
  await linha(page, 47).focus();
  Object.assign(loja.pedidos[3]!, { preparo: 'pronto', minutos: 30 });
  await assentar(page);
  const antes = loja.lidos.length;
  await passar(page, 2.9);
  await expect(linhas(page)).toHaveText(POR_ORDEM);
  await passar(page, 0.1);
  await expect(linhas(page).first()).toHaveText('Pedido 47CaioRetirada30 minPronto');
  expect(loja.lidos).toHaveLength(antes + 1);
  await expect(linha(page, 47)).toBeFocused();
  await teclar(page, 'Enter');
  await tocar(page, 'Cancelar pedido 47');
  await campo(page, 'Motivo do cancelamento').fill('Cliente desis');
  loja.pedidos = loja.pedidos.slice(0, 3);
  await passar(page, 3);
  await expect(linha(page, 47)).toHaveCount(0);
  await expect(page.locator(':focus')).toHaveValue('Cliente desis');
  // The row that opened it is gone: the focus goes to the title.
  await teclar(page, 'Escape');
  await expect(titulo(page)).toBeFocused();
  const esconder = (hidden: boolean) => page.evaluate((valor) => { Object.defineProperty(document, 'hidden', { value: valor, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
  await esconder(true);
  const escondida = loja.lidos.length;
  await passar(page, 60);
  loja.pedidos = [];
  await esconder(false);
  await expect(page.getByText('Nenhum pedido na fila. O próximo aparece aqui.')).toBeVisible();
  expect(loja.lidos).toHaveLength(escondida + 1);
});

test('uma resposta atrasada não troca a mais nova, e enquanto uma não chega a tela não pede outra', async ({ page, loja }) => {
  await abrir(page);
  await abrirPedido(page, 45);
  const soltar = segurar(loja.desvios, 'GET fila');
  loja.lidos = [];
  await passar(page, 9);
  await expect.poll(() => loja.lidos).toEqual(['fila']);
  loja.desvios = {};
  await tocar(page, 'Entregue', { certo: 'Pedido 45 entregue.' });
  await expect(linhas(page)).toHaveText(POR_ORDEM.slice(1));
  expect(loja.lidos).toEqual(['fila', 'fila']);
  expect(loja.enviados).toEqual([['POST pedidos/450/entregue', null]]); // the order that the window says, whatever the list does behind it
  soltar({ json: [{ ...loja.pedidos[1], preparo: 'pronto' }] });
  await assentar(page);
  await expect(linhas(page)).toHaveText(POR_ORDEM.slice(1));
});

test('sem conexão a lista fica e a tela diz há quanto tempo está parada, e quando volta o aviso some; sem a primeira resposta, dá para tentar de novo', async ({ page, loja }) => {
  loja.desvios = { 'GET fila': FORA_DO_AR };
  await abrir(page);
  await tocar(page, [], { errado: 'Os pedidos não chegaram. Confira a internet e tente de novo.' });
  loja.desvios = {};
  await tocar(page, 'Tentar de novo');
  await expect(linhas(page)).toHaveText(POR_ORDEM);
  loja.desvios = { 'GET fila': null };
  for (const [segundos, tempo] of [[3, 'menos de 1 min'], [120, '2 min']] as const) {
    await passar(page, segundos);
    await expect(page.getByRole('status').filter({ hasText: 'Atenção.' })).toHaveText(`Atenção. A lista está parada há ${tempo}: o sistema não responde. Ela volta a andar sozinha.`);
    await expect(linhas(page)).toHaveText(POR_ORDEM);
  }
  loja.desvios = {};
  await passar(page, 3);
  await expect(page.getByText('A lista está parada')).toHaveCount(0);
});

test('o endereço abre aquele pedido, acompanha o que a tela abre e fecha, e um que não chega ou não existe diz isso', async ({ page, loja }) => {
  loja.desvios = { 'GET pedidos/480': null };
  await abrir(page, '/fila?pedido=480');
  await tocar(page, [], { errado: SEM_CONEXAO });
  loja.desvios = {};
  await tocar(page, 'Ler o pedido de novo');
  await abriu(page, 48);
  await teclar(page, 'Escape');
  await expect(page).toHaveURL('/fila');
  await expect(titulo(page)).toBeFocused();
  await abrirPedido(page, 42);
  await expect(page).toHaveURL('/fila?pedido=420');
  await tocar(page, 'Fechar');
  await expect(linha(page, 42)).toBeFocused();
  await abrir(page, '/fila?pedido=999');
  await tocar(page, [], { errado: 'Pedido não encontrado' });
  await abrir(page, '/fila?pedido=abc');
  await expect(janela(page)).toHaveCount(0);
});

test('o pedido aberto mostra os itens com o que muda em cada um, a taxa, o total, a entrega, quem registrou e como foi pago, com o troco', async ({ page, loja }) => {
  const partes = (nome: string) => janela(page).locator('section', { has: page.getByRole('heading', { name: nome }) });
  Object.assign(loja.pedidos[2]!, DIVIDIDO);
  await abrir(page);
  await abrirPedido(page, 42);
  await expect(janela(page).getByRole('list', { name: 'Itens' }).getByRole('listitem')).toHaveText(['1 unX-baconsem cebola · sem tomate · mais Bacon extra · bem passadoR$ 27,00', '2 unRefrigerante lataR$ 18,00']);
  for (const texto of ['Entrega · Maria Lima', 'Taxa de entregaR$ 6,00', 'TotalR$ 51,00', 'Registrado por Ana Souza em 28/12/2026 19:11']) await expect(janela(page)).toContainText(texto);
  await expect(partes('Entregar em')).toHaveText('Entregar emRua das Flores, 10, CentroApto 31Portão azul(43) 99999-0000');
  await expect(partes('Pagamento')).toHaveText('PagamentoPixR$ 31,00DinheiroRecebido R$ 50,00, troco R$ 30,00R$ 20,00Corrigir forma de pagamentoVer cupom');
  await tocar(page, 'Fechar');
  await abrirPedido(page, 48);
  await expect(partes('Pagamento')).toHaveText('PagamentoAinda não foi pago.Ver cupom');
  await expect(janela(page)).not.toContainText(/Taxa de entrega|Entregar em/);
});

test('a janela só oferece o que cabe naquele pedido agora', async ({ page, loja }) => {
  test.slow(); // it opens the site nine times
  const [CANCELAR, CORRIGIR, CUPOM, RECEBER] = ['Cancelar pedido 48', 'Corrigir forma de pagamento', 'Ver cupom', 'Receber R$ 51,00'];
  const casos = [
    [{}, [CUPOM, CANCELAR, 'Pronto', 'Entregue', RECEBER]], [{ preparo: 'pronto' }, [CUPOM, CANCELAR, 'Entregue', RECEBER]], [{ preparo: 'entregue' }, [CUPOM, CANCELAR, RECEBER]],
    [PAGO, [CORRIGIR, CUPOM, CANCELAR, 'Pronto', 'Entregue']], [{ ...PAGO, preparo: 'pronto' }, [CORRIGIR, CUPOM, CANCELAR, 'Entregue']], [{ ...PAGO, preparo: 'entregue' }, [CORRIGIR, CUPOM, CANCELAR]], [CANCELADO, []], [{ ...PAGO, ...CANCELADO }, []],
  ] as const;
  for (const [como, botoes] of casos) {
    loja.pedidos = [pedido(48, 8, como)];
    await abrir(page, '/fila?pedido=480');
    await expect(janela(page).getByText('Total')).toBeVisible();
    await expect(acoes(page), JSON.stringify(como)).toHaveText([...botoes]);
  }
  Object.assign(loja, { caixa: null, pedidos: [pedido(48, 8, PAGO)] }); // with the register closed nothing can be corrected
  await abrir(page, '/fila?pedido=480');
  await expect(acoes(page)).toHaveText([CUPOM, CANCELAR, 'Pronto', 'Entregue']);
});

test('pronto e entregue fecham a janela e dizem o que houve, e entregar um pedido a receber pergunta antes', async ({ page, loja }) => {
  await abrir(page);
  await abrirPedido(page, 48);
  await tocar(page, 'Pronto', { certo: 'Pedido 48 pronto.' });
  await expect(linhas(page).nth(1)).toHaveText('Pedido 48João · Mesa 4Balcão8 minProntoA receber');
  await abrirPedido(page, 48);
  await expect(page.getByText('Pedido 48 pronto.')).toHaveCount(0);
  await tocar(page, 'Entregue');
  await expect(janela(page)).toContainText('O pedido 48 ainda não foi pago: falta receber R$ 51,00. Entregar assim mesmo? Ele continua em Pedidos a receber, no Caixa.');
  expect(loja.enviados).toHaveLength(1);
  await tocar(page, ['Voltar ao pedido', 'Entregue', 'Entregar sem receber'], { certo: 'Pedido 48 entregue.' });
  await expect(linhas(page)).toHaveCount(3);
  await expect(titulo(page)).toBeFocused();
  expect(loja.enviados).toEqual([['POST pedidos/480/pronto', null], ['POST pedidos/480/entregue', null]]);
});

const FORMAS = ['Dinheiro exato', 'Pix', 'Débito', 'Crédito'];
for (const [como, caminho, tocado, fazem] of [
  [{}, [], 'Receber R$ 51,00', FORMAS], [{}, [], 'Ver cupom', ['Imprimir']], [PAGO, [], 'Ver cupom', ['Imprimir']], [{}, [], 'Entregue', ['Entregar sem receber']], [{}, [], 'Cancelar pedido 48', ['Cancelar pedido 48']], [{}, ['Entregue'], 'Voltar ao pedido', ['Pronto']],
  [{}, ['Receber R$ 51,00'], 'Crédito', ['Pronto', 'Entregue']], [{}, ['Receber R$ 51,00', 'Dinheiro com troco', 'R$ 60,00'], 'Concluir', ['Pronto', 'Entregue']], [PAGO, [], 'Corrigir forma de pagamento', FORMAS], [PAGO, ['Cancelar pedido 48'], 'Voltar ao pedido', ['Pronto', 'Entregue']],
] as const) {
  test(`quem insiste no ponto de "${[...caminho, tocado].join('", "')}"${'pagamento' in como ? ' num pago' : ''} não paga, não cancela nem entrega sem querer`, async ({ page, loja }) => {
    const lados = async (nome: string) => { const { x, width } = (await (await firmar(page, botao(janela(page), nome))).boundingBox())!; return [x, x + width] as const; };
    loja.pedidos = [pedido(48, 8, como)];
    await abrir(page, '/fila?pedido=480');
    await tocar(page, caminho);
    const [inicio, fim] = await lados(tocado);
    await tocar(page, tocado);
    for (const nome of fazem) {
      const [esquerda, direita] = await lados(nome);
      expect(direita <= inicio || esquerda >= fim, `${nome} fica ao lado, qualquer que seja a altura da janela`).toBe(true);
    }
  });
}

test('receber usa a janela de pagamento, também com o caixa fechado, e volta ao pedido com o troco; corrigir usa a mesma, com PUT', async ({ page, loja }) => {
  loja.caixa = null;
  await abrir(page);
  await abrirPedido(page, 48);
  await tocar(page, ['Entregue', 'Receber R$ 51,00', 'Abrir caixa com R$ 0,00', 'Dinheiro com troco', 'R$ 60,00', 'Concluir'], { certo: 'Pedido 48 recebido. Troco de R$ 9,00.' });
  await expect(janela(page)).toContainText('DinheiroRecebido R$ 60,00, troco R$ 9,00R$ 51,00');
  await expect(linhas(page).nth(2)).toHaveText('Pedido 48João · Mesa 4Balcão8 minPreparando'); // at once, and not three seconds later
  await tocar(page, 'Corrigir forma de pagamento');
  await expect(janela(page).getByRole('heading', { level: 2 })).toHaveText('Corrigir pagamento do pedido 48');
  await tocar(page, ['Fechar', 'Corrigir forma de pagamento', 'Pix'], { certo: 'Pagamento do pedido 48 corrigido.' });
  await expect(janela(page)).toContainText('PixR$ 51,00');
  await teclar(page, 'Escape');
  await expect(linha(page, 48)).toBeFocused();
  expect(loja.enviados.slice(1)).toEqual([['POST pedidos/480/pagamento', { partes: [{ forma: 'dinheiro', valor_centavos: 5100, recebido_centavos: 6000 }] }], ['PUT pedidos/480/pagamento', { partes: [{ forma: 'pix', valor_centavos: 5100 }] }]]);
  // Closed in another device, the correction cannot be done any more: no window asks to open another register.
  await abrirPedido(page, 48);
  await tocar(page, 'Corrigir forma de pagamento');
  loja.caixa = null;
  await tocar(page, 'Débito', { errado: FRASES.outroCaixa });
  await expect(acoes(page)).toHaveText(['Ver cupom', 'Cancelar pedido 48', 'Pronto', 'Entregue']);
});

test('a aba do dia mostra todos os pedidos, com o motivo e quem cancelou, e dá para escolher outro dia', async ({ page, loja }) => {
  loja.pedidos = [pedido(48, 8, CANCELADO), pedido(45, 11, { preparo: 'entregue', ...PAGO }), pedido(42, 19)];
  await abrir(page);
  const soltar = segurar(loja.desvios, 'GET pedidos');
  await page.getByRole('radio', { name: 'Hoje' }).check();
  await expect(page.getByText('Carregando…')).toBeVisible(); // and not the open ones, under the name of the day
  soltar();
  await expect(linhas(page)).toHaveText(['Pedido 48Sem nomeBalcão19:22CanceladoCliente desistiu, por Bia LimaR$ 51,00', 'Pedido 45Sem nomeBalcão19:19EntregueR$ 51,00', 'Pedido 42Sem nomeBalcão19:11PreparandoA receberR$ 51,00']);
  await abrirPedido(page, 48);
  await expect(janela(page)).toContainText('CancelamentoCliente desistiuO lanche não foi feito.Por Bia Lima, com a senha de Davi Reis, em 28/12/2026 19:30PagamentoNão foi pago.');
  await tocar(page, 'Fechar');
  loja.desvios = { 'GET pedidos': { json: [] } };
  for (const [dia, nome] of [['2026-12-27', '27/12/2026'], ['2026-12-28', 'Hoje']] as const) {
    await page.getByLabel('Dia', { exact: true }).fill(dia);
    await expect(page.getByText('Nenhum pedido neste dia.')).toBeVisible();
    await expect(page.getByRole('radio', { name: nome })).toBeChecked();
  }
  expect([...new Set(loja.lidos.filter((lido) => /^pedidos(\?|$)/.test(lido)))]).toEqual(['pedidos', 'pedidos?dia=2026-12-27']);
});

test('cancelar um pedido não pago pede o motivo e se o lanche foi feito, e diz o que acontece com o estoque e com o dinheiro', async ({ page, loja }) => {
  await abrir(page);
  for (const [numero, feito, fim] of [[48, 'Não foi feito', 'voltou'], [42, 'Já foi feito', 'ficou como perda']] as const) {
    await abrirPedido(page, numero);
    await tocar(page, `Cancelar pedido ${numero}`);
    await expect(janela(page)).toContainText(`O pedido ${numero}, de R$ 51,00, será cancelado. Não dá para voltar atrás.`);
    await expect(janela(page).locator('li')).toHaveText(['Se não foi feito, o que ele tirou do estoque volta.', 'Se já foi feito, o estoque não volta: o que saiu fica como perda.', 'Nos dois casos, não há dinheiro a devolver.']);
    await expect(campo(page, 'Senha do dono')).toHaveCount(0);
    if (numero === 48) await (await firmar(page, janela(page).getByRole('radio', { name: feito }))).check();
    await tocar(page, `Cancelar pedido ${numero}`);
    await expect(page.locator(':focus')).toHaveAccessibleDescription('Escreva o motivo, como “cliente desistiu”.');
    await teclar(page, 'Pediu errado', 'Enter');
    if (numero === 42) {
      await tocar(page, `Cancelar pedido ${numero}`);
      await expect(janela(page).getByRole('radiogroup')).toHaveAccessibleDescription('Diga se o lanche já foi feito.');
      await expect(janela(page).getByRole('radio').first()).toBeFocused();
      await (await firmar(page, janela(page).getByRole('radio', { name: feito }))).check();
    }
    await tocar(page, `Cancelar pedido ${numero}`, { certo: `Pedido ${numero} cancelado. O que ele tirou do estoque ${fim}. Não há dinheiro a devolver.` });
    await expect(janela(page)).toContainText(/^Pedido \d+Fechar.*Cancelado/);
    await tocar(page, 'Fechar');
  }
  await expect(linhas(page)).toHaveCount(2);
  expect(loja.enviados).toEqual([[480, false], [420, true]].map(([id, lanche_feito]) => [`POST pedidos/${id}/cancelar`, { motivo: 'Pediu errado', lanche_feito }]));
});

test('cancelar um pago diz quanto volta e em que forma, e pede ao atendente a senha do dono, que ninguém vê, o navegador não guarda e some com a janela', async ({ page, loja }) => {
  const senha = campo(page, 'Senha do dono');
  await abrir(page);
  await abrirPedido(page, 47);
  await tocar(page, 'Cancelar pedido 47');
  await expect(janela(page).locator('li').last()).toHaveText('Nos dois casos, devolva ao cliente R$ 51,00: R$ 31,00 em Pix e R$ 20,00 em dinheiro. O valor sai do caixa aberto.');
  await preencher(page, 'Veio errado', 'Já foi feito');
  await tocar(page, 'Cancelar pedido 47');
  await expect(page.locator(':focus')).toHaveAccessibleDescription('Peça ao dono para digitar a senha dele.');
  expect(loja.enviados).toEqual([]);
  // The browser offers to keep what is in a field of the type "password", whatever its `autocomplete` says.
  await expect(senha).toHaveCSS('-webkit-text-security', 'disc');
  await expect(senha).not.toHaveAttribute('type', 'password');
  for (const [atributo, valor] of [['autocomplete', 'off'], ['spellcheck', 'false'], ['autocapitalize', 'none'], ['autocorrect', 'off']] as const) await expect(senha).toHaveAttribute(atributo, valor);
  const guardado = () => page.evaluate(() => JSON.stringify([location.href, history.state, { ...localStorage }, { ...sessionStorage }, document.cookie, document.documentElement.outerHTML]));
  for (const [status, frase] of [[403, FRASES.senhaErrada], [429, FRASES.espera], [409, FRASES.semCaixa], [422, FRASES.semDinheiro]] as const) {
    await senha.fill(SENHA_DO_DONO);
    loja.desvios['POST pedidos/470/cancelar'] = recusa(status, frase);
    await tocar(page, 'Cancelar pedido 47', { errado: frase });
    await expect(senha).toHaveValue(''); // not even for a second try: someone else may be there by then
    await expect(senha).toHaveAccessibleDescription(''); // nobody forgot it yet
    await expect(campo(page, 'Motivo do cancelamento')).toHaveValue('Veio errado');
    expect(await guardado()).not.toContain(SENHA_DO_DONO);
  }
  for (const sair of ['Voltar ao pedido', 'Fechar']) {
    await senha.fill(SENHA_DO_DONO);
    await tocar(page, sair);
    if (sair === 'Fechar') await abrirPedido(page, 47);
    await tocar(page, 'Cancelar pedido 47');
    await expect(senha).toHaveValue('');
  }
  loja.desvios = {};
  await preencher(page, ' Veio errado ', 'Já foi feito', SENHA_DO_DONO);
  await tocar(page, 'Cancelar pedido 47', { certo: 'Pedido 47 cancelado. O que ele tirou do estoque ficou como perda. Devolva ao cliente R$ 51,00: R$ 31,00 em Pix e R$ 20,00 em dinheiro.' });
  await expect(janela(page)).toContainText('Por Ana Souza, com a senha de Davi Reis, em 28/12/2026 19:30Pagamento devolvidoPixR$ 31,00');
  expect(await guardado()).not.toContain(SENHA_DO_DONO);
  expect(loja.enviados.at(-1)).toEqual(['POST pedidos/470/cancelar', { motivo: 'Veio errado', lanche_feito: true, senha_do_dono: SENHA_DO_DONO }]);
});

test('outro pedido no endereço começa do zero: nem o motivo nem a senha passam de um para o outro', async ({ page, loja: _ }) => {
  await abrir(page, '/fila?pedido=470');
  await tocar(page, 'Cancelar pedido 47');
  await preencher(page, 'Veio errado', 'Já foi feito', SENHA_DO_DONO);
  await irPara(page, '/fila?pedido=450');
  await tocar(page, 'Cancelar pedido 45');
  for (const nome of ['Motivo do cancelamento', 'Senha do dono']) await expect(campo(page, nome)).toHaveValue('');
});

test('a loja com mais de um dono pede também o e-mail, e o próprio dono cancela um pago sem senha', async ({ page, loja }) => {
  loja.donos.push('rui@lanchonete.com.br');
  await abrir(page);
  await abrirPedido(page, 47);
  await tocar(page, 'Cancelar pedido 47');
  await expect(janela(page).getByLabel(/^E-mail/)).toHaveCount(0);
  await preencher(page, 'Veio errado', 'Não foi feito', SENHA_DO_DONO);
  await tocar(page, 'Cancelar pedido 47', { errado: FRASES.doisDonos });
  await campo(page, 'E-mail do dono, se a loja tem mais de um').fill(' davi@lanchonete.com.br ');
  await campo(page, 'Senha do dono').fill(SENHA_DO_DONO);
  await tocar(page, 'Cancelar pedido 47', { certo: 'Pedido 47 cancelado. O que ele tirou do estoque voltou. Devolva ao cliente R$ 51,00: R$ 31,00 em Pix e R$ 20,00 em dinheiro.' });
  expect(loja.enviados.at(-1)![1]).toMatchObject({ senha_do_dono: SENHA_DO_DONO, email_do_dono: 'davi@lanchonete.com.br' });
  await abrir(page, '/fila?pedido=450', 'dono');
  await tocar(page, 'Cancelar pedido 45');
  await expect(janela(page).locator('li').last()).toHaveText('Nos dois casos, devolva ao cliente R$ 51,00 em Pix. O valor sai do caixa aberto.');
  await expect(campo(page, 'Senha do dono')).toHaveCount(0);
  await preencher(page, 'Veio errado', 'Não foi feito');
  await tocar(page, 'Cancelar pedido 45', { certo: 'Pedido 45 cancelado. O que ele tirou do estoque voltou. Devolva ao cliente R$ 51,00 em Pix.' });
  expect(loja.enviados.at(-1)).toEqual(['POST pedidos/450/cancelar', { motivo: 'Veio errado', lanche_feito: false }]);
});

test('com duas pessoas no mesmo pedido, a tela diz o que a outra fez, mostra o pedido como está e não repete nada', async ({ page, loja }) => {
  const [do48] = loja.pedidos as [ReturnType<typeof pedido>];
  const reabrir = async () => { Object.assign(do48, pedido(48, 8)); await passar(page, 3); await abrirPedido(page, 48); };
  await abrir(page);
  await abrirPedido(page, 48);
  Object.assign(do48, CANCELADO);
  await tocar(page, ['Entregue', 'Entregar sem receber'], { errado: FRASES.cancelado });
  await expect(acoes(page)).toHaveCount(0);
  await tocar(page, 'Fechar');
  // Paid meanwhile: the same question now says what goes back and asks for the password, with the reason still there.
  await reabrir();
  await tocar(page, 'Cancelar pedido 48');
  await preencher(page, 'Veio errado', 'Não foi feito');
  Object.assign(do48, PAGO);
  await tocar(page, 'Cancelar pedido 48', { errado: FRASES.semSenha });
  await expect(janela(page).locator('li').last()).toContainText('devolva ao cliente R$ 51,00 em Pix');
  await expect(campo(page, 'Motivo do cancelamento')).toHaveValue('Veio errado');
  await campo(page, 'Senha do dono').fill(SENHA_DO_DONO);
  Object.assign(do48, CANCELADO);
  await tocar(page, 'Cancelar pedido 48', { errado: FRASES.jaCancelado });
  await expect(janela(page)).toContainText('Cliente desistiuO lanche não foi feito.Por Bia Lima');
  await tocar(page, 'Fechar');
  await reabrir();
  await tocar(page, 'Receber R$ 51,00');
  Object.assign(do48, PAGO);
  await tocar(page, 'Débito', { errado: FRASES.outraForma });
  await expect(janela(page)).toContainText('PixR$ 51,00');
  expect(loja.enviados.map(([qual]) => qual)).toEqual(['POST pedidos/480/entregue', 'POST pedidos/480/cancelar', 'POST pedidos/480/cancelar', 'POST pedidos/480/pagamento']);
});

for (const [caminho, metodo, toques, certo, duvida, situacao] of [
  ['pronto', 'POST', ['Pronto'], 'Pedido 48 pronto.', 'Não sabemos se o pedido 48 ficou pronto.', 'em preparo e a receber'],
  ['pagamento', 'POST', ['Receber R$ 51,00', 'Dinheiro com troco', 'R$ 60,00', 'Concluir'], 'Pedido 48 recebido. Troco de R$ 9,00.', 'Não sabemos se o pagamento entrou.', 'em preparo e a receber'],
  ['pagamento', 'PUT', ['Corrigir forma de pagamento', 'Débito'], 'Pagamento do pedido 48 corrigido.', 'Não sabemos se o pagamento entrou.', 'em preparo e pago'],
  ['cancelar', 'POST', ['Cancelar pedido 48'], 'Pedido 48 cancelado. O que ele tirou do estoque voltou. Não há dinheiro a devolver.', 'Não sabemos se o pedido 48 foi cancelado.', 'em preparo e a receber'],
] as const) {
  const chamada = `${metodo} pedidos/480/${caminho}`;
  const agir = async (page: Page, loja: Loja, desvios: Loja['desvios'], fim?: Parameters<typeof tocar>[2]) => {
    await tocar(page, caminho === 'cancelar' ? toques : toques.slice(0, -1));
    if (caminho === 'cancelar') await preencher(page, 'Veio errado', 'Não foi feito');
    loja.desvios = desvios;
    await tocar(page, toques.at(-1)!, fim);
  };
  const comecar = async (page: Page, loja: Loja, ...daAcao: [Loja['desvios'], Parameters<typeof tocar>[2]?]) => {
    Object.assign(loja, { enviados: [], desvios: {}, pedidos: [pedido(48, 8, metodo === 'PUT' ? PAGO : {}), pedido(42, 19)] });
    await abrir(page, '/fila?pedido=480');
    await agir(page, loja, ...daAcao);
    await assentar(page).then(() => expect(loja.enviados).toHaveLength(1));
    loja.desvios = {};
  };
  test(`quando a resposta de ${metodo} ${caminho} se perde, a tela lê o pedido de novo e diz como ele ficou, sem mandar outra vez`, async ({ page, loja }) => {
    await comecar(page, loja, { [chamada]: 'gravou e caiu' }, { certo });
    await comecar(page, loja, { [chamada]: FORA_DO_AR }, { errado: `A resposta se perdeu. O pedido 48 está ${situacao}. Confira antes de tentar de novo.` }); // it did not enter, and the person may send it
    await tocar(page, toques.at(-1)!, { certo });
    expect(loja.enviados).toHaveLength(2);
    await comecar(page, loja, { [chamada]: 'gravou e caiu', 'GET pedidos/480': null }, { duvida }); // with no connection at all nobody knows, and trying again only reads
    await tocar(page, 'Tentar de novo', { certo });
    expect(loja.enviados).toHaveLength(1);
    await comecar(page, loja, { [chamada]: null, 'GET pedidos/480': null }, { duvida }); // whoever closes the window without knowing finds the order as it is, and what comes next is sent
    await tocar(page, 'Fechar');
    if (caminho !== 'pagamento') await abrirPedido(page, 48);
    await agir(page, loja, {}, { certo });
    expect(loja.enviados).toHaveLength(2);
  });
  for (const [lugar, como, presa, resposta] of [['/fila?pedido=420', 'chega', chamada, undefined], ['/fila?pedido=420', 'chega e falta ler a lista', 'GET fila', undefined], ['/fila?pedido=420', 'é uma recusa', chamada, recusa(409, FRASES.cancelado)], ['/estoque', 'chega', chamada, undefined], ['/entrar', 'chega', chamada, undefined], ['/entrar', 'se perde e falta ler o pedido', 'GET pedidos/480', undefined]] as const) {
    test(`quem sai para ${lugar} no meio de ${metodo} ${caminho} fica onde está quando a resposta ${como}`, async ({ page, context, loja }) => {
      const desvios: Loja['desvios'] = presa === 'GET pedidos/480' ? { [chamada]: null } : {};
      const soltar = segurar(desvios, presa);
      await comecar(page, loja, desvios);
      if (lugar === '/entrar') await context.newPage().then((outra) => outra.goto('/nada').then(() => guardar(outra, 'null'))); // the person leaves in another tab, in a screen that asks nothing
      else await irPara(page, lugar);
      await expect(page).toHaveURL(lugar);
      if (lugar === '/fila?pedido=420') await abriu(page, 42);
      loja.lidos = [];
      soltar(resposta);
      await assentar(page);
      await expect(page).toHaveURL(lugar);
      if (lugar !== '/fila?pedido=420') return expect(loja.lidos).toEqual([]);
      await expect(janela(page)).not.toContainText('Não deu certo.');
      await tocar(page, 'Pronto', { certo: 'Pedido 42 pronto.' });
    });
  }
}
