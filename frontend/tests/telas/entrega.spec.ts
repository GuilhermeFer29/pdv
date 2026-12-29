import { expect, type Page } from '@playwright/test';
import { abrirPronta, botao, campo, conferirTela, deuCerto, janela, salvar, salvarSemConexao, segurar, SEM_CONEXAO, simularLista, teclar, titulo, type Desvio, type Item } from './cadastro';
import { AGORA, digitar, insistir, tocar } from './caixa';
import { pedido } from './fila';
import { abrirTela } from './regras';
import { aviso, entrar, recusa, sair, SESSAO } from './simulacao';
import { abrir, abrirItem, atencao, conferirBotoes, itens, pedir, produto, PRODUTOS, test as base, type Enviado } from './venda';

const FLORES = { logradouro: 'Rua das Flores', numero: '120', bairro: 'Centro', complemento: 'Apto 31', referencia: 'Portão azul' };
const BREJO = { logradouro: 'Estrada do Brejo', numero: 's/n', bairro: 'Vila Nova', complemento: '', referencia: '' };
const [NAS_FLORES, NO_BREJO] = ['Rua das Flores, 120, Centro, Apto 31, Portão azul', 'Estrada do Brejo, s/n, Vila Nova'];
const cliente = (id: number, nome: string, telefone: string, ...enderecos: object[]): Item => ({ id, nome, telefone, observacao: '', enderecos });
const CLIENTES = [cliente(31, 'Maria da Silva', '43999990101', FLORES, BREJO), cliente(30, 'Mário Dias', '43988880202', BREJO), cliente(29, 'Bar do Zé', '4333330303')];
const RITA = { nome: 'Rita', telefone: '43988881111', observacao: '', enderecos: [FLORES] };
const vendido = (produto_id: number, nome: string, unidades: number, mais = {}) => ({ produto_id, nome, unidades, remocoes: [], adicionais: [], observacao: '', ...mais });
const pedidoDe = (id: number, ...deles: object[]) => ({ id, numero: id, dia: '2026-12-20', tipo: 'balcao', total_centavos: 0, criado_em: '2026-12-20T22:00:00Z', telefone: '43999990101', pagamentos: [], itens: deles });
/** What Maria asked for the last time, from a register that changed since then, and the time before that. */
const ULTIMOS = [
  pedidoDe(52, vendido(3, 'X-bacon', 2, { remocoes: ['sem cebola'], adicionais: [{ nome: 'Bacon extra' }], observacao: 'bem passado' }), vendido(4, 'X-salada', 1, { remocoes: ['sem picles'], adicionais: [{ nome: 'Queijo extra' }] }), vendido(41, 'Cerveja antiga', 1), vendido(8, 'Suco de laranja', 1), vendido(77, 'Pastel', 1)),
  pedidoDe(51, vendido(12, 'Açaí na tigela', 1)),
];
const test = base.extend<{ cadastro: Awaited<ReturnType<typeof simularLista>> }>({
  cadastro: async ({ context, api }, usar) => {
    for (const { id } of CLIENTES) api.respostas[`/api/clientes/${id}/pedidos`] = { json: id === 31 ? ULTIMOS : [] };
    const semAcento = (texto: unknown) => String(texto).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    await usar(await simularLista(context, 'clientes', CLIENTES, (todos, busca) => todos.filter(({ nome, telefone }) => semAcento(nome).includes(semAcento(busca)) || String(telefone).includes(busca.replace(/\D/g, '') || '?'))));
  },
});
const painel = (page: Page) => page.locator('aside');
const busca = (page: Page) => page.getByRole('textbox', { name: /^Cliente/ });
const taxa = (page: Page) => page.getByLabel('Taxa de entrega');
const tipo = (page: Page, qual: string) => page.getByRole('radio', { name: qual, exact: true }).check();
const sugestoes = (page: Page) => page.getByRole('region', { name: 'Clientes' }).getByRole('listitem');
/** Looks for the client as a person does and touches who has that name. */
const escolher = async (page: Page, digitado: string, nome: string) => { await busca(page).fill(digitado); await sugestoes(page).getByRole('button', { name: nome }).tap(); };
const motivo = (page: Page, frase: string) => expect(painel(page).getByRole('status').last()).toHaveText(frase);
const FALTA_TAXA = 'Escreva a taxa de entrega, como 5,00, ou marque Grátis.';
/** One X-bacon to be delivered to Maria, in the first address, with a fee of R$ 8,00: R$ 30,00. */
const montarEntrega = async (page: Page) => {
  await pedir(page, 'X-bacon');
  await tipo(page, 'Entrega');
  await escolher(page, '0101', 'Maria');
  await tocar(page, ['Escolher endereço', NAS_FLORES]);
  await taxa(page).fill('8');
};
const NO_PEDIDO = { tipo: 'entrega', nome: '', mesa: null, cliente_id: 31, endereco: FLORES, taxa_de_entrega_centavos: 800, total_centavos: 3000 };

test.beforeEach(({ page, balcao: _, cadastro: __ }) => abrir(page));

for (const width of [1366, 1024]) {
  test(`em ${width} px, com os campos da entrega, 30 itens e os maiores textos, o total e "Receber" ficam à vista, e tudo cumpre as regras do design`, async ({ page, balcao, cadastro, api }) => {
    await page.setViewportSize({ width, height: 768 });
    const pasteis = Array.from({ length: 28 }, (_, i) => produto(200 + i, `Pastel ${i}`, 1, 9990));
    balcao.produtos = [...PRODUTOS, ...pasteis];
    api.respostas['/api/clientes/100/pedidos'] = { json: [pedidoDe(60, ...pasteis.map(({ id, nome }) => vendido(id, nome, 1)))] };
    await page.reload();
    await montarEntrega(page);
    await pedir(page, 'Refrigerante lata');
    if (width === 1366) await page.screenshot({ path: '../docs/telas/venda-entrega.png', animations: 'disabled' });
    const longo = (letra: string) => ({ logradouro: letra.repeat(120), numero: '1234567890', bairro: letra.repeat(60), complemento: letra.repeat(60), referencia: letra.repeat(120) });
    cadastro.itens = Array.from({ length: 20 }, (_, i) => cliente(100 + i, 'W'.repeat(120), '43999990101', longo('Y'), longo('Z')));
    await tocar(page, 'Trocar cliente');
    await busca(page).fill('ww');
    await expect(sugestoes(page)).toHaveCount(20);
    await conferirTela(page, page.locator('main'), ['Receber R$ 29,00', 'Pronto']);
    await sugestoes(page).first().getByRole('button').tap();
    await tocar(page, 'Escolher endereço');
    await conferirTela(page, janela(page), ['Usar este endereço']);
    await botao(janela(page), /^Y/).tap();
    await taxa(page).fill('8');
    await tocar(page, 'Repetir último pedido');
    await expect(itens(page).nth(29)).toBeInViewport({ ratio: 0.9 });
    const total = 'Receber R$ 2.834,20';
    await conferirTela(page, page.locator('main'), [total, 'Pronto']);
    for (const peca of [painel(page).getByText('R$ 2.834,20', { exact: true }), botao(page, total), botao(page, 'Receber depois'), taxa(page), botao(page, 'Trocar endereço')]) await expect(peca).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => [...document.querySelectorAll('aside, aside *')].filter((el) => el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)).map((el) => el.ariaLabel))).toEqual(['Itens do pedido']);
  });
}

test('uma entrega pelo toque: o cliente aparece com 4 algarismos, o endereço vem do cadastro, a taxa escrita entra no total, e o que falta é dito junto dele', async ({ page, balcao, cadastro }) => {
  await tipo(page, 'Entrega');
  await pedir(page, 'X-bacon');
  await motivo(page, 'Escolha o cliente da entrega.');
  await busca(page).pressSequentially('010');
  await page.waitForTimeout(400);
  expect(cadastro.buscas).toEqual([]);
  await busca(page).pressSequentially('1');
  await expect(sugestoes(page)).toHaveText([`Maria da Silva(43) 99999-0101${NAS_FLORES}`]);
  await expect(itens(page)).toHaveCount(0); // the suggestions are in their place
  await sugestoes(page).getByRole('button').tap();
  await expect(botao(page, 'Trocar cliente')).toBeFocused();
  await motivo(page, 'Escolha o endereço da entrega.');
  await tocar(page, ['Escolher endereço', NAS_FLORES]);
  await expect(painel(page)).toContainText(NAS_FLORES);
  await motivo(page, FALTA_TAXA);
  await conferirBotoes(page, ['Receber depois', false], ['Receber R$ 22,00', false]);
  await taxa(page).fill('8,5');
  await expect(painel(page)).toContainText('Taxa de entregaR$ 8,50TotalR$ 30,50');
  await tocar(page, ['Receber R$ 30,50', 'Pix'], { certo: 'Pedido 48 pago em Pix e enviado para a cozinha.' });
  expect(balcao.enviados).toEqual([{ ...NO_PEDIDO, taxa_de_entrega_centavos: 850, total_centavos: 3050, identificador: expect.any(String), itens: [{ produto_id: 3, unidades: 1, remocoes: [], adicionais: [], observacao: '' }] }]);
  await expect(page.getByRole('radio', { name: 'Balcão' })).toBeChecked(); // and nothing of this client is left for the next one
  await tipo(page, 'Entrega');
  await expect(taxa(page)).toHaveValue('');
});

test('o aviso da entrega registrada traz "Ver cupom", e a via do cliente mostra a taxa, o endereço e, só enquanto não foi paga, "RECEBER"', async ({ page, balcao, api }) => {
  for (const [numero, toques, certo, pago] of [[48, ['Receber depois'], 'enviado para a cozinha. Falta receber R$ 30,00.', {}], [49, ['Receber R$ 30,00', 'Pix'], 'pago em Pix e enviado para a cozinha.', { pagamento: 'pago', pagamentos: [{ forma: 'pix', valor_centavos: 3000, recebido_centavos: null, troco_centavos: 0 }] }]] as const) {
    await montarEntrega(page);
    await tocar(page, toques, { certo: `Pedido ${numero} ${certo}` });
    const { tipo: qual, endereco, taxa_de_entrega_centavos, total_centavos } = balcao.enviados.at(-1)!;
    api.respostas[`/api/pedidos/${numero}0`] = { json: pedido(numero, 0, { tipo: qual, nome: 'Maria da Silva', telefone: '43999990101', endereco, taxa_de_entrega_centavos, total_centavos, itens: [{ ...vendido(3, 'X-bacon', 1), total_centavos: 2200 }], ...pago }) };
    await tocar(page, 'Ver cupom');
    const papel = janela(page).getByRole('region', { name: 'Cupom do cliente' });
    for (const linha of [`Pedido ${numero}`, /Taxa de entrega +R\$\s8,00/, 'Rua das Flores, 120, Centro', 'Apto 31', 'Portão azul']) await expect(papel).toContainText(linha);
    await expect(papel.getByText('RECEBER R$ 30,00')).toHaveCount(numero === 48 ? 1 : 0);
    await tocar(page, 'Fechar');
  }
});

test('depois de escolher o cliente, o painel fica sem toque um instante só: a lista que já saiu da tela não tira um segundo toque', async ({ page }) => {
  await page.clock.install({ time: AGORA });
  await page.clock.pauseAt(new Date(AGORA.getTime() + 60_000));
  await tipo(page, 'Entrega');
  await busca(page).fill('0101');
  await page.clock.runFor(300);
  await expect(sugestoes(page)).toHaveCount(1);
  await page.clock.runFor(300);
  await sugestoes(page).getByRole('button').tap({ timeout: 3000 });
  await page.clock.runFor(300);
  await page.waitForTimeout(200); // what the end of the search changes has time to reach the screen
  await botao(page, 'Escolher endereço').tap({ timeout: 3000 });
  await expect(janela(page)).toBeVisible();
});

test('uma entrega só com o teclado, num endereço escrito só para hoje, que não vai para o cadastro e volta para ser corrigido', async ({ page, balcao, cadastro }) => {
  await pedir(page, 'X-bacon');
  await tipo(page, 'Entrega');
  await teclar(page, 'F4', 'zé');
  await expect(sugestoes(page)).toHaveText(['Bar do Zé(43) 3333-0303']);
  await teclar(page, 'Tab', 'Enter');
  await expect(botao(page, 'Trocar cliente')).toBeFocused();
  await teclar(page, 'Tab', 'Enter'); // with no order to repeat, the next one is the address
  await expect(campo(page, 'Rua')).toBeFocused();
  for (const [nome, frase, certo] of [['Rua', 'Digite a rua.', 'Rua Nova'], ['Número', 'Digite o número, ou s/n.', '7'], ['Bairro', 'Digite o bairro.', 'Centro']] as const) {
    await teclar(page, 'Enter');
    await expect(campo(page, nome)).toHaveAccessibleDescription(frase);
    await expect(campo(page, nome)).toBeFocused();
    await teclar(page, certo);
  }
  await teclar(page, 'Enter');
  await expect(botao(page, 'Trocar endereço')).toBeFocused();
  await teclar(page, 'Enter');
  await campo(page, 'Número').fill('70');
  await teclar(page, 'Escape');
  await expect(janela(page)).toContainText('O que você digitou ainda não foi salvo.');
  await tocar(page, 'Continuar editando');
  await campo(page, 'Referência').press('Enter');
  await teclar(page, 'Tab', 'Tab', 'Enter'); // free
  await expect(painel(page)).toContainText('Taxa de entregaGrátisTotalR$ 22,00');
  await teclar(page, 'Enter'); // and no longer free
  await motivo(page, FALTA_TAXA);
  await teclar(page, 'F9');
  await expect(janela(page)).toHaveCount(0);
  await botao(page, 'Grátis').press('Enter');
  await digitar(page, ['F9', 'Tab', 'Tab', 'Enter'], { certo: 'Pedido 48 pago em Pix e enviado para a cozinha.' });
  expect(balcao.enviados).toMatchObject([{ ...NO_PEDIDO, cliente_id: 29, endereco: { logradouro: 'Rua Nova', numero: '70', bairro: 'Centro', complemento: '', referencia: '' }, taxa_de_entrega_centavos: 0, total_centavos: 2200 }]);
  expect(cadastro.enviados).toEqual([]);
});

test('a busca de cliente começa com 2 letras, espera a pessoa parar de digitar, não troca a resposta nova por uma atrasada e, se falha, deixa tentar de novo', async ({ page, cadastro }) => {
  const responder = segurar(cadastro.desvios, 'GET ?busca=mar');
  await busca(page).pressSequentially('m');
  await page.waitForTimeout(400);
  await busca(page).pressSequentially('ar');
  await expect(painel(page).getByText('Procurando…')).toBeVisible();
  await expect.poll(() => cadastro.buscas).toEqual(['mar']);
  await busca(page).pressSequentially('ia');
  await expect(sugestoes(page)).toHaveText([/^Maria da Silva/]);
  responder({ json: [CLIENTES[2]] });
  await page.waitForLoadState('networkidle');
  await expect(sugestoes(page)).toHaveText([/^Maria da Silva/]);
  cadastro.desvios = { GET: null };
  await busca(page).fill('mário');
  await expect(aviso(page)).toHaveText(`Não deu certo. ${SEM_CONEXAO}`);
  cadastro.desvios = {};
  await tocar(page, 'Tentar de novo');
  await expect(sugestoes(page).getByRole('button', { name: 'Mário Dias' })).toHaveCSS('pointer-events', 'none'); // a finger on its way was meant for what was there before
  await sugestoes(page).getByRole('button').tap();
  await tipo(page, 'Entrega');
  await expect(painel(page)).toContainText(NO_BREJO); // the only address of a client is already chosen
  expect(cadastro.buscas).toEqual(['mar', 'maria', 'mário', 'mário']);
});

test('quem não está no cadastro entra nele ali mesmo, com o que foi digitado, e já vai no pedido; sem resposta, tentar de novo não cadastra duas vezes', async ({ page, balcao, cadastro }) => {
  await pedir(page, 'X-bacon');
  await tipo(page, 'Entrega');
  await busca(page).fill('43 98888-1111');
  await expect(painel(page).getByText('Ninguém encontrado')).toBeVisible();
  await tocar(page, 'Cadastrar com esse telefone');
  for (const [nome, valor] of [['Nome', 'Rita'], ['Rua', FLORES.logradouro], ['Número', FLORES.numero], ['Bairro', FLORES.bairro], ['Complemento', FLORES.complemento], ['Referência', FLORES.referencia]] as const) await campo(page, nome).fill(valor);
  cadastro.desvios.POST = 'gravou e caiu';
  await salvarSemConexao(page);
  await salvar(page);
  await expect(janela(page)).toHaveCount(0);
  await expect(painel(page)).toContainText('Rita(43) 98888-1111');
  expect(cadastro.enviados).toEqual([['POST', RITA], ['PUT /101', RITA]]);
  await botao(page, 'Grátis').tap();
  await tocar(page, 'Receber depois', { certo: 'Pedido 48 enviado para a cozinha. Falta receber R$ 22,00.' });
  expect(balcao.enviados).toMatchObject([{ ...NO_PEDIDO, cliente_id: 101, taxa_de_entrega_centavos: 0, total_centavos: 2200 }]);
  await pedir(page, 'X-bacon');
  await escolher(page, 'rita', 'Rita'); // at the counter the client takes no address
  await tocar(page, 'Trocar cliente');
  await busca(page).fill('Joana');
  await tocar(page, 'Cadastrar com esse nome');
  await expect(campo(page, 'Nome')).toHaveValue('Joana');
  await expect(campo(page, 'Rua')).toHaveCount(0);
  await teclar(page, 'F9'); // the order could be received, but one window never opens over another
  await expect(janela(page)).toHaveCount(1);
});

test('na retirada o cliente do cadastro vale pelo nome, no balcão é opcional e basta para "Receber depois", e a taxa e o endereço só vão na entrega', async ({ page, balcao }) => {
  await montarEntrega(page);
  await tipo(page, 'Retirada');
  await expect(painel(page)).not.toContainText('Taxa');
  await expect(page.getByLabel(/^Nome/)).toHaveCount(0);
  await tocar(page, 'Receber depois', { certo: 'Pedido 48 enviado para a cozinha. Falta receber R$ 22,00.' });
  await pedir(page, 'X-bacon');
  await page.getByLabel('Nome (opcional)').fill('Rosa');
  await escolher(page, 'maria', 'Maria');
  await conferirBotoes(page, ['Receber depois', true], ['Receber R$ 22,00', true]);
  await page.getByLabel('Mesa (opcional)').fill('4');
  await tocar(page, ['Receber R$ 22,00', 'Pix'], { certo: 'Pedido 49 pago em Pix e enviado para a cozinha.' });
  await pedir(page, 'X-bacon');
  await tipo(page, 'Retirada');
  await escolher(page, 'maria', 'Maria');
  await tocar(page, 'Trocar cliente');
  await expect(busca(page)).toBeFocused();
  await expect(busca(page)).toHaveValue('');
  await motivo(page, 'Escreva o nome de quem vem buscar.');
  await tipo(page, 'Balcão');
  await busca(page).fill('mar'); // nobody was chosen, and the search does not stay for the next order
  await tocar(page, ['Receber R$ 22,00', 'Pix'], { certo: 'Pedido 50 pago em Pix e enviado para a cozinha.' });
  await expect(busca(page)).toHaveValue('');
  const comum = { identificador: expect.any(String), nome: '', cliente_id: 31, total_centavos: 2200, itens: [expect.anything()] };
  expect(balcao.enviados).toEqual([{ ...comum, tipo: 'retirada', mesa: null }, { ...comum, tipo: 'balcao', mesa: '4' }, { ...comum, cliente_id: undefined, tipo: 'balcao', mesa: '' }]);
});

test('a taxa é de um lugar só: outro endereço no lugar do que estava escolhido, ou outro cliente, tira a taxa escrita e desliga o receber', async ({ page }) => {
  await montarEntrega(page);
  await tocar(page, ['Trocar endereço', NAS_FLORES]); // the same one
  await expect(taxa(page)).toHaveValue('8');
  await tocar(page, ['Trocar endereço', NO_BREJO]);
  await expect(taxa(page)).toHaveValue('');
  await motivo(page, FALTA_TAXA);
  await conferirBotoes(page, ['Receber depois', false], ['Receber R$ 22,00', false]);
  await taxa(page).fill('12');
  await tocar(page, 'Trocar cliente');
  await expect(taxa(page)).toHaveValue('');
  await escolher(page, 'mário', 'Mário');
  await expect(painel(page)).toContainText(NO_BREJO); // the only address of a client chooses itself, and brings no fee
  await motivo(page, FALTA_TAXA);
  await conferirBotoes(page, ['Receber depois', false], ['Receber R$ 22,00', false]);
});

test('"Repetir último pedido" junta os itens ao pedido, com o cadastro e o preço de hoje, diz pelo nome o que não volta, e o segundo toque não pede tudo de novo', async ({ page, api, balcao }) => {
  balcao.produtos = PRODUTOS.map((cada) => (cada.id === 3 ? { ...cada, nome: 'X-bacon da casa', preco_centavos: 2500 } : cada));
  await page.reload();
  await pedir(page, 'X-bacon', 'X-salada');
  const chegar = api.segurar('/api/clientes/31/pedidos');
  await escolher(page, 'maria', 'Maria');
  await expect(botao(page, 'Repetir último pedido')).toBeDisabled();
  chegar(null);
  api.respostas['/api/clientes/31/pedidos'] = { json: ULTIMOS };
  await tocar(page, 'Buscar o último pedido de novo');
  await expect(botao(page, 'Repetir último pedido')).toBeEnabled();
  await insistir(page, 'Repetir último pedido');
  await expect(itens(page)).toHaveText(['1 unX-bacon da casaR$ 25,00', '2 unX-saladaR$ 38,00', '2 unX-bacon da casasem cebola, mais bacon extra, bem passadoR$ 60,00']);
  for (const tela of ['Caixa', 'Venda']) await page.getByRole('link', { name: tela }).tap(); // leaving the screen does not forget that it was repeated
  await expect(botao(page, 'Último pedido repetido')).toBeDisabled();
  await atencao(page, 'Confira com o cliente: X-salada não tem mais “sem picles”; X-salada não tem mais “Queijo extra”; Cerveja antiga não está mais à venda; Suco de laranja 400 ml acabou no estoque; Pastel não está mais à venda.');
  await tocar(page, 'Trocar cliente');
  await escolher(page, 'maria', 'Maria');
  await expect(botao(page, 'Repetir último pedido')).toBeEnabled(); // whoever is chosen again starts over
  await tocar(page, ['Receber R$ 123,00', 'Pix'], { certo: 'Pedido 48 pago em Pix e enviado para a cozinha.' });
  await escolher(page, 'mário', 'Mário');
  await expect(botao(page, 'Nenhum pedido anterior')).toBeDisabled();
});

const guardado = (page: Page) => page.evaluate(() => localStorage.getItem('pdv-venda'));
const interrompida = (page: Page) => page.getByRole('region', { name: 'Venda interrompida' });
/** Sends the order, gets no answer and reloads the page, with the API back. */
const cairAoEnviar = async (page: Page, loja: { desvios: Record<string, Desvio> }, como: Desvio, montar = montarEntrega) => {
  await montar(page);
  loja.desvios = { pedidos: como };
  await tocar(page, 'Receber depois');
  loja.desvios = {};
  await page.reload();
};

test('a venda que não foi registrada volta depois de recarregar: diz quantos itens e para quem, busca o cliente de novo e pede o endereço, e nada do cadastro fica no navegador', async ({ page, balcao, cadastro, loja }) => {
  await montarEntrega(page);
  await abrirItem(page, 0, 'Uma unidade a mais', 'sem cebola', 'Voltar ao pedido');
  await pedir(page, 'Refrigerante lata');
  const texto = (await guardado(page))!;
  for (const doCadastro of ['Maria', '4399', 'Flores', 'Centro', 'Apto', 'azul']) expect(texto).not.toContain(doCadastro);
  cadastro.desvios.GET = null;
  const chegar = segurar(loja.desvios, 'produtos');
  await page.reload();
  await expect(aviso(page)).toHaveText(`Não deu certo. ${SEM_CONEXAO}`);
  const lugar = await botao(page, 'Retomar').boundingBox();
  cadastro.desvios = { 'GET ?busca=': { json: [CLIENTES[1]] } }; // she is not one of the last ones that were registered: the phone of her last order finds her
  await tocar(page, 'Tentar de novo');
  await expect(interrompida(page)).toContainText('Venda interrompidaEntregaMaria da Silva, 3 itens, às 19:30.');
  await expect(botao(page, 'Retomar')).toBeDisabled(); // it needs the products, which are on their way
  chegar();
  await expect(botao(page, 'Retomar')).toBeEnabled();
  expect(await botao(page, 'Retomar').boundingBox()).toEqual(lugar);
  for (const width of [360, 1366]) {
    await page.setViewportSize({ width, height: 768 });
    await expect(botao(page, 'Voltar aos produtos')).toHaveCount(0);
    await conferirTela(page, page.locator('main'), ['Receber R$ 0,00', 'Pronto']);
    await expect(page.getByRole('group', { name: 'Produtos' })).toBeVisible({ visible: width === 1366 }); // on a phone it takes the screen, as the order does
  }
  await pedir(page, 'X-salada'); // nothing else starts before the person decides
  await page.getByRole('radio', { name: 'Retirada' }).tap();
  await atencao(page, 'Antes de começar outra venda, toque em Retomar ou em Descartar.');
  await expect(painel(page)).toContainText('TotalR$ 0,00');
  balcao.produtos = PRODUTOS.map((cada) => (cada.id === 3 ? { ...cada, preco_centavos: 2500 } : cada.id === 7 ? { ...cada, vendavel: false } : cada));
  await page.reload(); // and nothing was lost meanwhile
  await tocar(page, 'Retomar');
  await expect(titulo(page)).toBeFocused();
  await atencao(page, 'Confira com o cliente: Refrigerante lata não está mais à venda.');
  await expect(itens(page)).toHaveText(['2 unX-baconsem cebolaR$ 50,00']);
  await motivo(page, 'Escolha o endereço da entrega.');
  await tocar(page, ['Escolher endereço', NO_BREJO]);
  await expect(taxa(page)).toHaveValue('8'); // there was no address before this one, so the fee is still the one that was said
  await tocar(page, ['Receber R$ 58,00', 'Pix'], { certo: 'Pedido 48 pago em Pix e enviado para a cozinha.' });
  expect(balcao.enviados).toMatchObject([{ ...NO_PEDIDO, endereco: BREJO, total_centavos: 5800 }]);
  expect(await guardado(page)).toBeNull();
});

test('a venda interrompida some ao descartar, ao sair e no dia seguinte, e é só de quem estava vendendo', async ({ page, api }) => {
  const montar = async () => { await pedir(page, 'X-bacon'); await page.getByLabel('Nome (opcional)').fill('Rosa'); await page.getByLabel('Mesa (opcional)').fill('4'); };
  await montar();
  await page.reload();
  await expect(interrompida(page)).toContainText('Rosa · Mesa 4, 1 item, às 19:30.');
  await tocar(page, 'Descartar');
  await expect(titulo(page)).toBeFocused();
  expect(await guardado(page)).toBeNull();
  await montar();
  const minha = { ...SESSAO, perfil: 'atendente' };
  await abrirPronta(page, '/venda', { ...minha, nome: 'Bia' });
  await expect(interrompida(page)).toHaveCount(0);
  await abrirPronta(page, '/venda', minha);
  await expect(interrompida(page)).toBeVisible();
  api.respostas['/api/entrar'] = { json: minha };
  await sair(page).tap();
  await entrar(page);
  await expect(page.getByText('O pedido está vazio.')).toBeVisible();
  await montar();
  for (const [hora, frase] of [['02:59', 'Antes de começar outra venda'], ['03:01', 'O pedido está vazio.']] as const) { // around midnight in Brasília
    await page.clock.setFixedTime(new Date(`2026-12-29T${hora}:00Z`));
    await page.reload();
    await expect(painel(page)).toContainText(frase);
  }
  expect(await guardado(page)).toBeNull();
});

/** What went to the API: the questions, which have a total that no order has, and the orders. */
const PERGUNTA = Number.MAX_SAFE_INTEGER;
const separar = (enviados: Enviado[]) => [true, false].map((pergunta) => enviados.filter(({ total_centavos }) => (total_centavos === PERGUNTA) === pergunta)) as [Enviado[], Enviado[]];

test('o pedido que entrou e ficou sem resposta antes da queda é reconhecido pelo identificador: só falta receber, e ele não entra duas vezes, mesmo que o cadastro do cliente não seja achado', async ({ page, balcao, loja, cadastro }) => {
  await pedir(page, 'X-bacon');
  await escolher(page, 'mário', 'Mário');
  loja.desvios.pedidos = 'gravou e caiu';
  await tocar(page, ['Receber R$ 22,00', 'Pix'], { duvida: 'Não sabemos se o pagamento entrou. O pedido também não foi confirmado.' });
  balcao.produtos = PRODUTOS.map((cada) => (cada.id === 3 ? { ...cada, preco_centavos: 2500, vendavel: false } : cada)); // what changed since then does not change what was sent
  cadastro.desvios['GET ?busca='] = { json: [] };
  await page.reload();
  await expect(interrompida(page)).toContainText('Cliente do cadastro, 1 item');
  await expect(interrompida(page)).toContainText('Este pedido foi enviado, e a resposta não chegou. Retomar confere se ele entrou, e nada entra duas vezes.');
  segurar(loja.desvios, 'pedidos');
  await tocar(page, 'Retomar');
  await expect(page.getByText('Enviando…')).toBeVisible();
  await page.reload(); // in the middle of asking
  loja.desvios = {};
  await tocar(page, 'Retomar');
  await expect(painel(page)).toContainText('Pedido 48A receber');
  expect(await guardado(page)).toBeNull();
  await tocar(page, ['Receber R$ 22,00', 'Pix'], { certo: 'Pedido 48 pago em Pix e enviado para a cozinha.' });
  const [perguntas, pedidos] = separar(balcao.enviados);
  expect(pedidos).toEqual(pedidos.map(() => balcao.enviados[0]));
  expect(perguntas).toEqual(perguntas.map(() => ({ ...balcao.enviados[0], total_centavos: PERGUNTA })));
  expect([perguntas.length, loja.pedidos.length]).toEqual([2, 1]);
});

for (const onde of ['Balcão', 'Retirada']) {
  test(`${onde}: o pedido que nunca chegou à API não vai para a cozinha ao retomar: a tela diz que não entrou, ele volta para ser mudado, e enviar é outro toque`, async ({ page, balcao, loja }) => {
    await pedir(page, 'X-bacon');
    await tipo(page, onde);
    await page.getByLabel(/^Nome/).fill('Rosa');
    segurar(loja.desvios, 'pedidos');
    await tocar(page, 'Receber depois');
    await expect(page.getByText('Enviando…')).toBeVisible();
    await page.reload(); // in the middle of sending
    loja.desvios = {};
    await tocar(page, 'Retomar');
    await atencao(page, 'O pedido enviado antes da interrupção não entrou, e nada foi para a cozinha. Confira e envie de novo.');
    await expect(itens(page)).toHaveText(['1 unX-baconR$ 22,00']);
    await expect(page.getByLabel(/^Nome/)).toHaveValue('Rosa');
    expect([separar(balcao.enviados)[1].length, loja.pedidos.length]).toEqual([1, 0]); // only the one from before the fall
    await pedir(page, 'X-salada');
    await tocar(page, 'Receber depois', { certo: 'Pedido 48 enviado para a cozinha. Falta receber R$ 41,00.' });
    expect(new Set(balcao.enviados.map(({ identificador }) => identificador)).size).toBe(1);
    expect(loja.pedidos).toHaveLength(1);
  });
}

test('quem sai do sistema enquanto o pedido retomado é enviado lê o resultado na volta, com o nome do cliente, e o pedido que alguém já recebeu termina sozinho', async ({ page, balcao, loja, api }) => {
  const comMaria = async () => { await pedir(page, 'X-bacon'); await escolher(page, 'maria', 'Maria'); };
  await cairAoEnviar(page, loja, 'gravou e caiu', comMaria);
  const responder = segurar(loja.desvios, 'pedidos');
  await tocar(page, 'Retomar');
  await expect.poll(() => balcao.enviados.length).toBe(2); // the question
  const chegar = segurar(loja.desvios, 'pedidos');
  responder();
  await expect.poll(() => balcao.enviados.length).toBe(3); // it had entered, and goes again to be paid
  await sair(page).tap();
  await tocar(page, 'Sair mesmo assim');
  chegar();
  api.respostas['/api/entrar'] = { json: { ...SESSAO, perfil: 'atendente' } };
  await entrar(page);
  await deuCerto(page, 'Sobre o pedido que você enviou antes de sair (Maria da Silva, R$ 22,00): Pedido 48 enviado para a cozinha. Falta receber R$ 22,00.');
  await cairAoEnviar(page, loja, 'gravou e caiu', comMaria);
  loja.pedidos = loja.pedidos.map((cada) => ({ ...cada, pagamentos: [{ forma: 'dinheiro', troco_centavos: null }] }));
  await tocar(page, 'Retomar', { certo: 'Pedido 49 pago em dinheiro e enviado para a cozinha.' });
});

test('a entrega que ficou sem resposta não muda; depois da queda, a API é perguntada pelo identificador, e se ela não entrou a tela diz e pede o endereço de novo', async ({ page, balcao, loja }) => {
  await montarEntrega(page);
  loja.desvios.pedidos = null;
  await tocar(page, 'Receber depois');
  for (const nome of ['Trocar cliente', 'Trocar endereço', 'Repetir último pedido', 'Grátis']) {
    await tocar(page, nome);
    await atencao(page, 'Este pedido foi enviado, e a resposta não chegou. Toque em Receber ou em Receber depois para saber se ele entrou: nada entra duas vezes.');
  }
  await expect(janela(page)).toHaveCount(0);
  await expect(botao(page, 'Repetir último pedido')).toBeEnabled(); // it did not go in, so it may be asked again
  await page.reload();
  await tocar(page, 'Retomar');
  await expect(aviso(page)).toHaveText(`Não deu certo. Não sabemos se o pedido entrou. ${SEM_CONEXAO}`);
  const chegar = segurar(loja.desvios, 'pedidos');
  await tocar(page, 'Retomar');
  await expect(botao(page, 'Descartar')).toBeDisabled(); // not while the API is asked about it
  await sair(page).tap();
  await expect(janela(page)).toContainText('O último pedido foi enviado, e a resposta não chegou.');
  await tocar(page, 'Continuar aqui');
  chegar();
  await atencao(page, 'O pedido enviado antes da interrupção não entrou. O endereço não fica guardado neste navegador: escolha-o de novo e envie.');
  await motivo(page, 'Escolha o endereço da entrega.');
  await tocar(page, ['Escolher endereço', NO_BREJO, 'Receber depois'], { certo: 'Pedido 48 enviado para a cozinha. Falta receber R$ 30,00.' });
  expect(balcao.enviados.at(-1)).toMatchObject({ ...NO_PEDIDO, endereco: BREJO, identificador: balcao.enviados[0]!.identificador });
  expect(loja.pedidos).toHaveLength(1);
});

test('a entrega que já tinha entrado não entra de novo, mesmo que chegue à API só depois da pergunta e com outro endereço: a tela diz isso e onde receber', async ({ page, balcao, loja }) => {
  const TINHA_ENTRADO = 'Este pedido já tinha entrado antes da interrupção, com os dados daquela hora, e não entrou outro. Nada foi cobrado agora: confira na fila e receba no Caixa.';
  await cairAoEnviar(page, loja, 'gravou e caiu');
  loja.desvios.pedidos = recusa(409, 'Este número já é de um pedido.'); // another sentence for the same refusal: what counts is that no right total came with it
  await tocar(page, 'Retomar');
  await atencao(page, TINHA_ENTRADO);
  await expect(page.getByText('O pedido está vazio.')).toBeVisible();
  await cairAoEnviar(page, loja, null);
  await tocar(page, ['Retomar', 'Escolher endereço', NO_BREJO]);
  await page.evaluate((corpo) => fetch('/api/pedidos', { method: 'POST', body: corpo }), JSON.stringify(balcao.enviados.at(-2))); // the one that was lost arrives now
  await tocar(page, ['Receber R$ 30,00', 'Pix']);
  await atencao(page, TINHA_ENTRADO);
  await expect(janela(page)).toHaveCount(0);
  expect([loja.pedidos.length, loja.enviados.length]).toEqual([2, 0]);
});

test('sem lugar no navegador para guardar a venda, ela continua, e a tela avisa com calma que ela se perde se o computador desligar', async ({ page }) => {
  const SEM_LUGAR = 'Esta venda não está sendo guardada neste computador: se ele desligar, ela se perde. Você pode continuar vendendo.';
  const quebrar = (metodo: 'setItem' | 'removeItem', erro: string) => page.evaluate(([qual, nome]) => {
    Object.assign(window, { [qual!]: Storage.prototype[qual as 'setItem'] });
    Storage.prototype[qual as 'setItem'] = () => { throw new DOMException('Não coube', nome); };
  }, [metodo, erro]);
  await pedir(page, 'X-bacon');
  await quebrar('setItem', 'QuotaExceededError');
  await pedir(page, 'X-salada');
  await atencao(page, SEM_LUGAR);
  expect(await guardado(page)).toBeNull(); // what was there no longer says how the sale is
  await page.getByLabel('Nome (opcional)').fill('Rosa');
  await atencao(page, SEM_LUGAR); // it stays while it is true
  await page.evaluate('Storage.prototype.setItem = window.setItem');
  await pedir(page, 'X-tudo');
  await expect(page.getByText(SEM_LUGAR)).toHaveCount(0);
  expect(await guardado(page)).not.toBeNull();
  await quebrar('setItem', 'QuotaExceededError');
  await quebrar('removeItem', 'SecurityError');
  await tocar(page, ['Receber R$ 69,00', 'Pix'], { certo: 'Pedido 48 pago em Pix e enviado para a cozinha.' });
  await expect(page.getByText('O pedido está vazio.')).toBeVisible();
});

test('com duas abas, uma vazia não apaga a venda que a outra guardou, e cada uma só apaga a sua', async ({ page, context }) => {
  const outra = await context.newPage();
  await outra.clock.setFixedTime(AGORA);
  await abrirTela(outra, '/venda');
  await pedir(page, 'X-bacon');
  await tipo(outra, 'Retirada');
  await expect(outra.getByLabel('Nome de quem vem buscar')).toBeVisible();
  expect(await guardado(page)).not.toBeNull();
  await pedir(outra, 'X-tudo'); // the browser keeps one sale, the last one that changed
  await pedir(page, 'X-salada');
  await abrirItem(outra, 0, 'Remover do pedido');
  await expect(itens(outra)).toHaveCount(0);
  await page.reload();
  await expect(interrompida(page)).toContainText('Balcão, 2 itens');
  await tocar(page, 'Descartar');
  expect(await guardado(page)).toBeNull();
});

test('o que está guardado no navegador e não dá para ler não derruba a tela: a venda começa vazia', async ({ page }) => {
  await pedir(page, 'X-bacon');
  const { de, quando, enviado } = JSON.parse((await guardado(page))!) as { de: string; quando: number; enviado: object };
  for (const estragado of ['isto não é JSON', 'null', '5', { de, quando }, { de, quando, enviado: {} }, { de, quando, enviado: { ...enviado, itens: 'x' } }, { de, enviado }]) {
    // The page keeps its own sale until it goes away, so the text is changed as the next one opens.
    await page.addInitScript((texto) => localStorage.setItem('pdv-venda', texto), typeof estragado === 'string' ? estragado : JSON.stringify(estragado));
    await page.reload();
    await expect(page.getByText('O pedido está vazio.'), JSON.stringify(estragado)).toBeVisible();
    await expect(interrompida(page)).toHaveCount(0);
  }
  await pedir(page, 'X-tudo');
  await expect(itens(page)).toHaveCount(1);
});
