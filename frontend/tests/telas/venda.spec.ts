import { expect, type Locator, type Page } from '@playwright/test';
import { botao, campo, conferirTela, deuCerto, janela, segurar, teclar, titulo } from './cadastro';
import { AGORA, digitar, ler, tocar } from './caixa';
import { aviso, chamar, entrar, guardar, recusa, sair, SESSAO, VENCIDA, type Resposta } from './simulacao';
import { abrir, abrirItem, atencao, bloco, blocos, conferirBotoes, fila, itens, NA_FILA, pedir, produto, PRODUTOS, test } from './venda';

const [RECEBER, PAGAMENTO, LATA] = ['Receber R$ 51,00', 'pedidos/480/pagamento', '2000000000015'];
const BIA = { ...SESSAO, nome: 'Bia Lima', perfil: 'atendente', token: 'outra.sessao.assinatura' };
const pago = (numero: number, forma: string) => `Pedido ${numero} pago em ${forma} e enviado para a cozinha.`;
const busca = (page: Page) => page.getByRole('textbox', { name: 'Buscar produto' });
const nome = (page: Page) => page.getByRole('textbox', { name: /^Nome/ });
const mesa = (page: Page) => page.getByLabel('Mesa (opcional)');
const opcao = (page: Page, qual: string) => page.getByRole('radio', { name: qual, exact: true });
const painel = (page: Page) => page.locator('aside');
/** The order of the picture: two X-bacon without onion and a soda, R$ 51,00. */
const montar = async (page: Page) => {
  await pedir(page, 'X-bacon', 'X-bacon', 'Refrigerante lata');
  await abrirItem(page, 0, 'sem cebola', 'Voltar ao pedido');
};

test.beforeEach(({ page, balcao: _ }) => abrir(page));

for (const [width, colunas, largura] of [[1366, 4, 380], [1024, 3, 320]] as const) {
  test(`em ${width} px, com 40 produtos e 30 itens, o total, "Receber" e a fila ficam à vista, só as duas listas rolam, e tudo cumpre as regras do design`, async ({ page, balcao }) => {
    await page.setViewportSize({ width, height: 768 });
    await montar(page);
    await expect(janela(page)).toHaveCount(0);
    await blocos(page).first().evaluate((el) => { el.parentElement!.scrollTop = 0; }); // a touch of the test, made while the screen takes none, scrolls the list to try again
    await page.screenshot({ path: `../docs/telas/venda${width === 1366 ? '' : '-tablet'}.png`, animations: 'disabled' });
    await abrirItem(page, 0).then(() => conferirTela(page, janela(page), ['Voltar ao pedido']));
    balcao.produtos = Array.from({ length: 40 }, (_, i) => produto(100 + i, `Refrigerante de guaraná ${i} de 2 litros`, 2, 9990, { disponivel: 9, situacao: 'acabando' }));
    await page.reload();
    await tocar(page, 'Descartar'); // the order that the reload left in the middle
    await opcao(page, 'Bebidas').check();
    for (let i = 0; i < 30; i += 1) await blocos(page).nth(i).tap();
    await expect(itens(page).nth(29)).toBeInViewport({ ratio: 0.9 }); // the line that has just come in
    await fila(page).nth(5).focus(); // the Tab key brings any card into view, and the first ones come back when it leaves
    await mesa(page).fill('4');
    const total = 'Receber R$ 2.997,00';
    await conferirTela(page, page.locator('main'), [total, 'Pronto']);
    for (const peca of [painel(page).getByText('R$ 2.997,00', { exact: true }), botao(page, total), botao(page, 'Receber depois'), fila(page).first(), botao(page, 'Ver fila (6)')]) await expect(peca).toBeInViewport({ ratio: 1 });
    await expect(botao(page, total)).toHaveCSS('height', '64px');
    expect(await page.evaluate(() => {
      const [produtos, barra] = [[...document.querySelectorAll('[aria-label="Produtos"] button')], document.querySelector('[aria-label="Fila"]')!.getBoundingClientRect()];
      return {
        colunas: new Set(produtos.map((el) => el.getBoundingClientRect().x)).size, largura: document.querySelector('aside')!.getBoundingClientRect().width, cortados: produtos.filter((el) => el.scrollWidth > el.clientWidth).length,
        rolam: [...document.querySelectorAll('main *')].filter((el) => el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)).map((el) => el.ariaLabel),
        cartoesPeloMeio: [...document.querySelectorAll('[aria-label="Fila"] button')].map((el) => el.getBoundingClientRect()).filter(({ top, bottom, right }) => top < barra.bottom && (bottom > barra.bottom || right > barra.right)).length,
      };
    })).toEqual({ colunas, largura, cortados: 0, rolam: ['Produtos', 'Itens do pedido'], cartoesPeloMeio: 0 });
    await expect(fila(page).first().getByText('11 min').locator('..')).toHaveCSS('position', width === 1366 ? 'static' : 'absolute'); // on a tablet, only the number and the state
  });
}

test('um lanche comum sai em três toques, o pedido só é registrado no último, e a tela fica pronta para o próximo', async ({ page, balcao, loja }) => {
  await expect(page.getByText('O pedido está vazio. Toque em um produto para começar.')).toBeVisible();
  await opcao(page, 'Lanches').check();
  await pedir(page, 'X-bacon');
  await tocar(page, 'Receber R$ 22,00');
  expect(balcao.enviados).toEqual([]);
  loja.desvios.produtos = null; // what the products were before stays there
  await tocar(page, 'Pix', { certo: pago(48, 'Pix'), foco: titulo(page) });
  expect(balcao.enviados).toEqual([{ identificador: expect.any(String), tipo: 'balcao', nome: '', mesa: '', total_centavos: 2200, itens: [{ produto_id: 3, unidades: 1, remocoes: [], adicionais: [], observacao: '' }] }]);
  expect(loja.enviados).toEqual([['pedidos/480/pagamento', { partes: [{ forma: 'pix', valor_centavos: 2200 }] }]]);
  await conferirBotoes(page, ['Receber R$ 0,00', false]);
  await expect(opcao(page, 'Mais vendidos')).toBeChecked();
  await pedir(page, 'X-bacon'); // the notice stays until the next order starts
  await expect(page.getByText('Deu certo.')).toHaveCount(0);
  await tocar(page, ['Receber R$ 22,00', 'Dinheiro com troco', 'R$ 50,00', 'Concluir'], { certo: `${pago(49, 'dinheiro')} Troco de R$ 28,00.` });
  expect(balcao.enviados[1]!.identificador).not.toBe(balcao.enviados[0]!.identificador);
});

test('uma venda só com o teclado: F2 busca sem acento em todas as categorias, F4 vai para o cliente, F9 recebe e Esc fecha', async ({ page, balcao }) => {
  await opcao(page, 'Bebidas').check();
  await teclar(page, 'F9', 'F2', 'nada com isso'); // this F9 has nothing to receive
  await expect(page.getByText('Nenhum produto com esse nome. Confira o que foi digitado.')).toBeVisible();
  await teclar(page, 'F2', 'ACAI', 'Tab', 'Tab', 'Enter', 'F4', 'Tab', 'Rosa', 'Tab', 'Varanda 2', 'Tab', 'Enter', 'F9'); // one window at a time
  await expect(janela(page).getByRole('heading')).toHaveText('Açaí na tigela');
  await botao(janela(page), 'Uma unidade a mais').press('Enter');
  await teclar(page, 'Escape');
  await expect(page.getByText('Observação')).toHaveCount(0); // the page hears that a window closed a moment after it closes
  await teclar(page, 'F9', 'Escape');
  await expect(page.getByText('Dinheiro exato')).toHaveCount(0);
  await digitar(page, ['F9', 'Tab', 'Tab', 'Enter'], { certo: pago(48, 'Pix') });
  expect(balcao.enviados).toMatchObject([{ nome: 'Rosa', mesa: 'Varanda 2', total_centavos: 3200, itens: [{ produto_id: 12, unidades: 2 }] }]);
});

test('o leitor de código põe o produto no pedido de qualquer ponto da tela, sem apertar botão nem escrever em campo, e digitar devagar continua sendo digitar', async ({ page, balcao, loja }) => {
  await page.clock.install({ time: AGORA });
  await page.reload();
  await expect(blocos(page).first()).toBeVisible();
  await page.clock.pauseAt(new Date(AGORA.getTime() + 60_000));
  const lerCodigo = async (codigo: string, frase?: string) => { await teclar(page, codigo, 'Enter'); await page.clock.runFor(1000); if (frase) await atencao(page, frase); };
  await bloco(page, 'X-bacon').focus();
  await lerCodigo(LATA);
  await nome(page).fill('Rosa');
  await lerCodigo(LATA);
  await abrirItem(page, 0);
  await campo(page, 'Observação').fill('bem gelado');
  await lerCodigo(LATA);
  await botao(page, 'Receber R$ 21,00').focus(); // the window has closed
  await lerCodigo('7891000100103', 'Nenhum produto tem o código 7891000100103. Leia de novo ou busque pelo nome.');
  await lerCodigo('2000000000099', 'Cerveja antiga tem este código, mas não está à venda.');
  await lerCodigo('2000000000046', 'Suco de laranja 400 ml acabou no estoque e não pode ser vendido. Se chegou mais, lance a entrada em Estoque.');
  await expect(itens(page)).toHaveText(['2 unRefrigerante latabem geladoR$ 14,00', '1 unRefrigerante lataR$ 7,00']);
  await busca(page).focus();
  for (const tecla of LATA) { await teclar(page, tecla); await page.clock.runFor(51); }
  await teclar(page, 'Enter', '123', 'Enter'); // the last three are too few for a code
  await expect(busca(page)).toHaveValue(`${LATA}123`);
  // With the window that asks before leaving the system, neither the reader nor F9 does anything.
  loja.desvios.pedidos = null;
  await tocar(page, 'Receber depois');
  await sair(page).tap();
  await expect(janela(page)).toContainText('a resposta não chegou');
  await lerCodigo('7891000100103');
  await teclar(page, 'F9');
  await expect(janela(page).getByRole('heading')).toHaveText('Sair do sistema');
  await tocar(page, 'Continuar aqui');
  await expect(page.getByText('Nenhum produto tem o código')).toHaveCount(0);
  loja.desvios = {};
  await page.clock.resume();
  await tocar(page, ['Receber R$ 21,00', 'Dinheiro com troco']);
  await digitar(page, ['2100', 'Enter'], { certo: pago(48, 'dinheiro') }); // with the payment open, the numbers are money
  expect(balcao.enviados).toMatchObject(Array(2).fill({ nome: 'Rosa', total_centavos: 2100 }));
});

test('"Mais vendidos" vem primeiro, na ordem da API, e depois só as categorias com produto à venda', async ({ page, api }) => {
  const abas = page.getByRole('radiogroup', { name: 'Categorias' });
  await expect(abas.locator('label')).toHaveText(['Mais vendidos', 'Lanches', 'Bebidas', 'Sem categoria']);
  await expect(blocos(page)).toHaveText([/^X-bacon/, /^X-salada/, /^X-tudo/, /^X-frango/, /^Batata/, /^Refrigerante/, /^Suco/, /^Água/, /^Açaí/, /^Hambúrguer/]);
  await opcao(page, 'Bebidas').check();
  await expect(blocos(page)).toHaveText([/^Refrigerante/, /^Suco/, /^Água/]);
  await busca(page).fill('x bacon');
  await expect(abas.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(blocos(page)).toHaveText([/^X-bacon/]);
  await opcao(page, 'Mais vendidos').check();
  await expect(blocos(page)).toHaveCount(10);
  api.respostas['/api/produtos/mais-vendidos'] = { json: [] };
  await page.reload();
  await expect(page.getByText('Os mais vendidos aparecem aqui depois das primeiras vendas. Escolha uma categoria ou busque pelo nome.')).toBeVisible();
});

test('os selos já contam o que está no pedido, o esgotado explica o motivo, e lanche nunca tem selo', async ({ page }) => {
  await expect(page.getByText(/^(Acabando|Esgotado)$/)).toHaveText(['Esgotado', 'Acabando']);
  await pedir(page, ...Array(3).fill('Refrigerante lata'));
  await expect(bloco(page, 'Refrigerante lata')).toContainText('Acabando');
  await pedir(page, 'Refrigerante lata', 'Refrigerante lata', ...Array(6).fill('X-bacon'));
  await expect(bloco(page, 'Refrigerante lata')).toContainText('Esgotado');
  await expect(bloco(page, 'X-bacon')).toHaveText('X-baconR$ 22,00');
  await bloco(page, 'Refrigerante lata').tap({ force: true });
  await atencao(page, 'Tudo o que resta de Refrigerante lata já está neste pedido. Se chegou mais, lance a entrada em Estoque.');
  await tocar(page, 'Fechar aviso', { foco: titulo(page) });
  await abrirItem(page, 0);
  await expect(botao(janela(page), 'Uma unidade a mais')).toBeDisabled();
  await expect(janela(page).getByText('O estoque não tem mais nenhuma unidade.')).toBeVisible();
  await tocar(page, ['Uma unidade a menos', 'Voltar ao pedido']);
  await expect(bloco(page, 'Refrigerante lata')).toContainText('Acabando');
});

test('tocar na linha muda a quantidade, tira, acrescenta e anota; escolhas diferentes ficam em linhas diferentes, e as iguais se juntam', async ({ page, balcao }) => {
  await pedir(page, 'X-bacon');
  await abrirItem(page, 0, 'sem cebola', 'Voltar ao pedido');
  await pedir(page, 'X-bacon', 'X-salada');
  await expect(itens(page)).toHaveText(['1 unX-baconsem cebolaR$ 22,00', '1 unX-baconR$ 22,00', '1 unX-saladaR$ 19,00']);
  await abrirItem(page, 2, 'Remover do pedido');
  await expect(titulo(page)).toBeFocused();
  await abrirItem(page, 1, 'sem cebola');
  await teclar(page, 'Escape');
  await expect(itens(page)).toHaveText(['2 unX-baconsem cebolaR$ 44,00']);
  await abrirItem(page, 0, 'Uma unidade a menos');
  await expect(botao(janela(page), 'Uma unidade a menos')).toBeDisabled();
  await tocar(page, ['Uma unidade a mais', 'Uma unidade a mais', 'sem cebola', 'sem tomate', 'sem cebola', 'Bacon extra R$ 5,00']);
  await campo(page, 'Observação').fill('bem passado');
  await expect(janela(page).locator('[aria-pressed="true"]')).toHaveText(['sem cebola', 'sem tomate', 'Bacon extraR$ 5,00']);
  await tocar(page, 'Fechar');
  await expect(itens(page)).toHaveText(['3 unX-baconsem cebola, sem tomate, mais bacon extra, bem passadoR$ 81,00']);
  await tocar(page, ['Receber R$ 81,00', 'Crédito'], { certo: pago(48, 'crédito') });
  expect(balcao.enviados[0]!.itens).toEqual([{ produto_id: 3, unidades: 3, remocoes: ['sem cebola', 'sem tomate'], adicionais: ['Bacon extra'], observacao: 'bem passado' }]);
});

test('outro toque no produto soma, e o segundo toque no mesmo ponto nunca faz outra coisa', async ({ page }) => {
  const duasVezes = async (alvo: Locator) => {
    await page.waitForTimeout(400); // what has just come takes no touch
    const { x, y, width, height } = (await alvo.boundingBox())!;
    for (let vez = 0; vez < 2; vez += 1) await page.touchscreen.tap(x + width / 2, y + height / 2);
  };
  await page.setViewportSize({ width: 1366, height: 450 });
  await bloco(page, 'Suco de laranja').press('Enter'); // sold out: a notice comes over the products
  await duasVezes(botao(page, 'Fechar aviso'));
  await bloco(page, 'Suco de laranja').press('Enter');
  await blocos(page).last().evaluate((el) => { el.parentElement!.scrollTop = 1000; });
  await duasVezes(bloco(page, 'Hambúrguer simples')); // the notice goes away, and the product stays where it is
  await abrirItem(page, 0);
  await duasVezes(botao(janela(page), 'Fechar'));
  await expect(itens(page)).toHaveText(['2 unHambúrguer simplesR$ 30,00']);
  await tocar(page, 'Receber R$ 30,00');
  await duasVezes(botao(janela(page), 'Pix'));
  await deuCerto(page, pago(48, 'Pix'));
});

test('no balcão o nome e a mesa são opcionais, na retirada o nome é preciso, e "Receber depois" manda para a cozinha quem tem como ser chamado', async ({ page, balcao, loja }) => {
  await expect(page.getByRole('radiogroup', { name: 'Tipo de pedido' }).locator('label')).toHaveText(['Balcão', 'Retirada', 'Entrega']);
  await montar(page);
  await conferirBotoes(page, [RECEBER, true]);
  await mesa(page).fill('4');
  await conferirBotoes(page, ['Receber depois', true], [RECEBER, true]);
  await opcao(page, 'Retirada').check();
  await expect(mesa(page)).toHaveCount(0);
  await expect(page.getByText('Escreva o nome de quem vem buscar.')).toBeVisible();
  await conferirBotoes(page, ['Receber depois', false], [RECEBER, false]);
  await nome(page).fill('Diego');
  await tocar(page, 'Receber depois', { certo: 'Pedido 48 enviado para a cozinha. Falta receber R$ 51,00.', foco: titulo(page) });
  expect(balcao.enviados).toMatchObject([{ tipo: 'retirada', nome: 'Diego', mesa: null, total_centavos: 5100 }]);
  expect(loja.enviados).toEqual([]);
});

test('o preço que mudou no caminho mostra o total certo e pede para confirmar, e o estoque que faltou diz qual produto; o pedido continua montado', async ({ page, balcao, loja }) => {
  const mudou = (total: string) => `O pedido não entrou, e nada foi cobrado. Um preço mudou, e o total certo é R$ ${total}. Confirme com o cliente antes de continuar.`;
  const errado = 'O pedido não entrou, e nada foi cobrado. Falta estoque de Refrigerante lata para este pedido. Resta: 0 un';
  await montar(page);
  await mesa(page).fill('4');
  loja.desvios.pedidos = recusa(409, 'Falta estoque de Refrigerante lata para este pedido. Resta: 0 un');
  await tocar(page, [RECEBER, 'Pix'], { errado });
  await tocar(page, ['Fechar', 'Receber depois'], { errado });
  await abrirItem(page, 1, 'Uma unidade a mais', 'Uma unidade a menos', 'Voltar ao pedido'); // refused, it can be put right
  loja.desvios = {};
  balcao.produtos = PRODUTOS.map((cada) => (cada.id === 3 ? { ...cada, preco_centavos: 2300 } : cada));
  await tocar(page, 'Receber depois', { errado: mudou('53,00') });
  // Without the new prices, the total is the one that the API said. After a change nobody knows it, until they arrive.
  balcao.produtos = PRODUTOS;
  loja.desvios.produtos = null;
  await tocar(page, ['Receber R$ 53,00', 'Pix'], { errado: mudou('51,00'), valores: { Total: 'R$ 51,00' } });
  await tocar(page, 'Fechar');
  await pedir(page, 'X-salada');
  await expect(painel(page)).toContainText('Um preço mudou, e os preços novos ainda não chegaram. Espere um instante.');
  await conferirBotoes(page, ['Receber depois', false], ['Receber ', false]);
  loja.desvios = {};
  await tocar(page, ['Receber R$ 70,00', 'Débito'], { certo: pago(48, 'débito') });
  const numeros = balcao.enviados.map(({ identificador }) => identificador);
  expect(numeros.map((numero) => numeros.indexOf(numero))).toEqual([0, 0, 2, 3, 4]); // what changed after a refusal is another order
});

test('sem resposta, receber de novo manda o mesmo pedido, que não muda nem entra duas vezes', async ({ page, balcao, loja }) => {
  await montar(page);
  loja.desvios.pedidos = 'gravou e caiu';
  await tocar(page, [RECEBER, 'Pix'], { duvida: 'Não sabemos se o pagamento entrou. O pedido também não foi confirmado.' });
  await tocar(page, 'Fechar');
  for (const mexer of [() => pedir(page, 'X-tudo'), () => itens(page).first().getByRole('button').tap(), () => opcao(page, 'Retirada').tap(), () => nome(page).pressSequentially('R')]) await mexer();
  await atencao(page, 'Este pedido foi enviado, e a resposta não chegou. Toque em Receber para saber se ele entrou: nada entra duas vezes.');
  await sair(page).tap();
  await expect(janela(page)).toContainText('O último pedido foi enviado, e a resposta não chegou. Se ele entrou, fica no Caixa, nos pedidos a receber.');
  loja.desvios = {};
  await tocar(page, ['Continuar aqui', RECEBER, 'Pix'], { certo: pago(48, 'Pix') });
  expect(balcao.enviados).toEqual([balcao.enviados[0], balcao.enviados[0]]);
});

test('quem sai da tela durante o envio e volta encontra "Enviando…", sem poder enviar nem receber, e depois o que resultou, tenha a resposta chegado antes ou depois', async ({ page, balcao, loja, api }) => {
  api.respostas['/api/clientes'] = { json: [] };
  const respostas: [Resposta | undefined, { errado?: string; certo?: string }][] = [[recusa(409, 'Falta pão.'), { errado: 'O pedido não entrou, e nada foi cobrado. Falta pão.' }], [null, {}], [undefined, { certo: 'Falta receber R$ 51,00.' }]];
  for (const [numero, voltaAntes] of [[48, true], [49, false]] as const) {
    await montar(page);
    await nome(page).fill('Rosa');
    for (const [resposta, { errado, certo }] of respostas) {
      const soltar = segurar(loja.desvios, 'pedidos');
      await tocar(page, 'Receber depois');
      await page.getByRole('link', { name: 'Clientes' }).tap();
      if (!voltaAntes) soltar(resposta);
      await chamar(page, '/clientes'); // what was answered has arrived
      await page.getByRole('link', { name: 'Venda' }).tap();
      if (voltaAntes) {
        await expect(painel(page).getByText('Enviando…')).toBeVisible();
        await expect(page.getByText('Atenção.')).toHaveCount(0);
        await teclar(page, 'F9'); // a window here would keep the next touches from the page
        await conferirBotoes(page, ['Receber depois', false], [RECEBER, false]);
        soltar(resposta);
      }
      await ler(page, { errado, certo: certo && `Pedido ${numero} enviado para a cozinha. ${certo}` });
      if (resposta === null) await atencao(page, 'Este pedido foi enviado, e a resposta não chegou. Toque em Receber ou em Receber depois para saber se ele entrou: nada entra duas vezes.');
      await expect(itens(page)).toHaveCount(certo ? 0 : 2);
      loja.desvios = {};
    }
  }
  expect(balcao.enviados).toEqual([0, 0, 0, 3, 3, 3].map((qual) => balcao.enviados[qual]));
  expect(new Set(balcao.enviados.map(({ identificador }) => identificador)).size).toBe(2);
});

for (const [caso, resposta, aviso] of [
  ['entrou', undefined, 'Deu certo. Sobre o pedido que você enviou antes de sair (Rosa · Mesa 4, R$ 51,00): Pedido 48 enviado para a cozinha. Falta receber R$ 51,00.'],
  ['foi recusado', recusa(409, 'Falta pão.'), 'Não deu certo. Sobre o pedido que você enviou antes de sair (Rosa · Mesa 4, R$ 51,00): O pedido não entrou, e nada foi cobrado. Falta pão.'],
  ['ficou sem resposta', null, 'Atenção. Sobre o pedido que você enviou antes de sair (Rosa · Mesa 4, R$ 51,00): Não sabemos se ele entrou: confira na Fila antes de fazer de novo.'],
] as const) {
  test(`sair do sistema durante o envio pergunta antes; se o pedido ${caso}, quem enviou lê isso quando volta, e quem entrou no lugar não vê nada nem perde o seu`, async ({ page, loja, api }) => {
    await montar(page);
    await nome(page).fill('Rosa');
    await mesa(page).fill('4');
    const soltar = segurar(loja.desvios, 'pedidos');
    await tocar(page, 'Receber depois');
    await sair(page).tap();
    await expect(janela(page)).toContainText('O pedido ainda está sendo enviado. Se você sair agora, o resultado aparece quando você entrar de novo neste aparelho.');
    api.respostas['/api/entrar'] = { json: BIA };
    await tocar(page, 'Sair mesmo assim');
    await entrar(page);
    await pedir(page, 'X-tudo');
    await conferirBotoes(page, ['Receber R$ 28,00', true]);
    soltar(resposta);
    await chamar(page, '/clientes'); // what was answered has arrived
    await expect(itens(page)).toHaveText(['1 unX-tudoR$ 28,00']);
    await expect(page.getByText('Sobre o pedido')).toHaveCount(0);
    await sair(page).tap();
    api.respostas['/api/entrar'] = { json: { ...SESSAO, perfil: 'atendente' } };
    await entrar(page);
    await expect(page.getByText(aviso)).toBeVisible();
    await expect(botao(page, 'Ver cupom')).toHaveCount(caso === 'entrou' ? 1 : 0);
    await expect(itens(page)).toHaveCount(0);
  });
}

test('a pergunta de sair fecha quando o pedido acaba de ser enviado, e não volta sozinha no próximo', async ({ page, loja }) => {
  for (const numero of [48, 49]) {
    await montar(page);
    await nome(page).fill('Rosa');
    const soltar = segurar(loja.desvios, 'pedidos');
    await tocar(page, 'Receber depois');
    await expect(page.getByText('Enviando…')).toBeVisible();
    await expect(janela(page)).toHaveCount(0);
    if (numero === 48) await sair(page).tap();
    if (numero === 48) await expect(janela(page)).toContainText('O pedido ainda está sendo enviado.');
    soltar();
    await expect(janela(page)).toHaveCount(0);
    await ler(page, { certo: `Pedido ${numero} enviado para a cozinha. Falta receber R$ 51,00.` });
    loja.desvios = {};
  }
});

test('se a sessão termina entre o pedido e o pagamento, ninguém paga em nome de quem enviou, e o aviso é de atenção', async ({ page, balcao, loja }) => {
  await pedir(page, 'X-tudo');
  const soltar = segurar(loja.desvios, 'pedidos');
  await tocar(page, ['Receber R$ 28,00', 'Pix']);
  await expect.poll(() => balcao.enviados.length).toBe(1);
  await guardar(page, JSON.stringify(BIA));
  soltar();
  await atencao(page, 'A sua sessão terminou antes do pagamento. Pedido 48 enviado para a cozinha. Falta receber R$ 28,00.');
  await expect(botao(page, 'Ver cupom')).toBeVisible();
  expect(loja.enviados).toEqual([]);
});

test('se o pedido entrou e o pagamento não, a tela diz isso e só o pagamento falta: receber agora, ou depois, sem outro pedido', async ({ page, balcao, loja }) => {
  const NA_COZINHA = 'O pedido 48 já foi para a cozinha, e o pagamento não foi confirmado. Receba agora, ou toque em Receber depois para começar outro.';
  const duvida = 'Não sabemos se o pagamento entrou. O pedido 48 já foi para a cozinha.';
  await montar(page);
  loja.desvios[PAGAMENTO] = null;
  await tocar(page, [RECEBER, 'Pix'], { duvida });
  loja.desvios = { [PAGAMENTO]: recusa(422, 'O pagamento não foi gravado.') };
  await tocar(page, 'Tentar de novo', { errado: 'O pedido 48 já foi para a cozinha. O pagamento não foi gravado.' });
  loja.desvios = { pedidos: recusa(409, 'Recusado.') }; // whatever comes later, a registered order stays registered
  await tocar(page, ['Fechar', 'Receber depois'], { errado: 'O pedido 48 já foi para a cozinha. Recusado.' });
  await expect(painel(page)).toContainText('Pedido 48A receber');
  await pedir(page, 'X-tudo');
  await atencao(page, NA_COZINHA);
  await sair(page).tap();
  await expect(janela(page)).toContainText('O pedido 48 já foi para a cozinha, e o pagamento não foi confirmado. Se você sair, ele fica no Caixa, nos pedidos a receber.');
  await tocar(page, 'Continuar aqui');
  loja.desvios = { [PAGAMENTO]: 'gravou e caiu' };
  await tocar(page, RECEBER);
  await expect(janela(page).getByRole('heading')).toHaveText('Receber pedido 48');
  await tocar(page, 'Dinheiro exato', { duvida });
  loja.pedidos = loja.pedidos.map((cada) => ({ ...cada, pagamentos: [{ forma: 'dinheiro', troco_centavos: null }] })); // it had entered, and the API says so
  await tocar(page, ['Fechar', 'Receber depois'], { certo: pago(48, 'dinheiro') });
  expect(balcao.enviados).toEqual(balcao.enviados.map(() => balcao.enviados[0]));
  expect(loja.enviados).toHaveLength(3);
});

test('sair da tela, ou perder a sessão, mantém o pedido que estava sendo montado; sair do sistema, não', async ({ page, api }) => {
  await montar(page);
  await nome(page).fill('Rosa');
  await page.getByRole('link', { name: 'Clientes' }).tap();
  await expect(titulo(page)).toHaveText('Clientes');
  await page.getByRole('link', { name: 'Venda' }).tap();
  api.respostas['/api/entrar'] = { json: BIA };
  api.respostas['/api/clientes'] = VENCIDA;
  await chamar(page, '/clientes');
  await entrar(page);
  await expect(itens(page)).toHaveText(['2 unX-baconsem cebolaR$ 44,00', '1 unRefrigerante lataR$ 7,00']);
  await expect(nome(page)).toHaveValue('Rosa');
  await bloco(page, 'Suco de laranja').press('Enter');
  await expect(page.getByText('Atenção.')).toBeVisible();
  await sair(page).tap();
  await entrar(page);
  await expect(titulo(page)).toHaveText('Venda');
  await expect(itens(page)).toHaveCount(0);
  await expect(page.getByText('Atenção.')).toHaveCount(0);
});

test('a fila mostra os pedidos abertos na ordem da API, a cada 3 segundos, sem mexer no foco nem no que se digita, e para com a aba escondida', async ({ page, balcao, loja }) => {
  const total = (quantos: number) => expect(fila(page).last()).toHaveText(`Ver fila (${quantos})`);
  /** The queue changes in the API and the time passes: how many times the page asked, and what the bar shows. */
  const passar = async (naApi: typeof NA_FILA, naTela: number, tempo = 3000, pesquisas = 1) => {
    const antes = balcao.consultas;
    balcao.fila = naApi;
    await page.clock.runFor(tempo);
    await expect.poll(() => balcao.consultas - antes).toBe(pesquisas);
    await total(naTela);
  };
  await page.clock.install({ time: AGORA });
  await page.reload();
  await total(6);
  await page.clock.pauseAt(new Date(AGORA.getTime() + 60_000));
  await chamar(page, '/fila'); // what was asked before this is already counted
  await expect(fila(page)).toHaveText(['Pedido 45Balcão11 minPronto', 'Pedido 42Retirada19 minAtrasado', 'Pedido 43Carla Mendes17 minAtrasado', 'Pedido 44Rosa · Mesa 412 minPreparando', 'Pedido 46Diego8 minPreparando', 'Pedido 47Mesa 73 minPreparando', 'Ver fila (6)']);
  await busca(page).pressSequentially('bac');
  await passar(NA_FILA.slice(1), 5);
  await expect(page.locator(':focus')).toHaveValue('bac');
  await fila(page).nth(1).focus();
  await passar([NA_FILA[2]!, NA_FILA[1]!], 2);
  await expect(fila(page).first()).toBeFocused(); // the same card, now in another place
  await expect(fila(page).first()).toHaveCSS('pointer-events', 'none'); // a finger on its way was meant for the other
  const soltar = segurar(loja.desvios, 'fila');
  await passar([], 2);
  loja.desvios = {};
  await passar([], 2, 6000, 0); // while an answer does not come, nothing else is asked
  soltar({ json: [] });
  await total(0);
  await expect(page.getByText('Nenhum pedido na fila. O próximo aparece aqui.')).toBeVisible();
  await passar(NA_FILA.slice(1), 5); // and when it comes, the asking goes on
  await passar([], 0);
  const esconder = (oculta: boolean) => page.evaluate((valor) => { Object.defineProperty(document, 'hidden', { value: valor, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, oculta);
  await esconder(true); // hidden, it stops, and coming back it asks at once
  await passar(NA_FILA, 0, 30_000, 0);
  await esconder(false);
  await total(6);
  // Without a connection the cards stay, and the bar says for how long nothing has arrived. The products come again by themselves too, once a minute.
  loja.desvios.fila = null;
  balcao.produtos = [produto(99, 'X-bacon duplo', 1, 3000)];
  for (const [tempo, frase] of [[3000, 'menos de 1 min'], [120_000, '2 min']] as const) {
    await page.clock.fastForward(tempo); // each clock rings once: rung many times in a moment, one call would outlive its deadline
    await expect(page.getByText(`Sem conexão. A fila está parada há ${frase}.`)).toBeVisible();
  }
  await total(6);
  await expect(blocos(page)).toHaveText(['X-bacon duploR$ 30,00']);
  await expect(blocos(page)).toHaveCSS('pointer-events', 'none');
  loja.desvios = {};
  await page.clock.runFor(3000);
  await expect(page.getByText('Sem conexão.')).toHaveCount(0);
  await botao(page, /^Pedido 42/).tap();
  await expect(page).toHaveURL('/fila?pedido=420'); // its register, and not the number of the day, which repeats
});

test('sem os produtos, a tela diz e deixa tentar de novo; no celular, os produtos e o pedido são duas telas, com o total embaixo; sem caixa, receber o abre antes de registrar', async ({ page, balcao, loja, api }) => {
  Object.assign(loja, { caixa: null, desvios: { produtos: null } });
  await page.reload();
  await expect(aviso(page)).toHaveText('Não deu certo. Os produtos não chegaram. Confira a internet e tente de novo.');
  loja.desvios = {};
  await tocar(page, 'Tentar de novo');
  await page.setViewportSize({ width: 360, height: 740 });
  await pedir(page, 'X-bacon', 'X-salada');
  await expect(page.locator('main').getByText('R$ 41,00').last()).toBeInViewport({ ratio: 1 });
  await conferirTela(page, page.locator('main'), ['Ver pedido (2)', 'Pronto']);
  expect(await botao(page, 'Ver pedido (2)').evaluate((el) => el.scrollHeight - el.clientHeight), 'a palavra cabe no botão').toBe(0);
  await tocar(page, 'Ver pedido (2)');
  await page.setViewportSize({ width: 360, height: 480 }); // with the keyboard of the phone open, the order scrolls
  await expect(blocos(page).first()).toBeHidden();
  await conferirTela(page, page.locator('main'), ['Receber R$ 41,00', 'Pronto']);
  await tocar(page, ['Voltar aos produtos', 'Ver pedido (2)', 'Receber R$ 41,00', 'Abrir caixa com R$ 0,00', 'Fechar', 'Receber R$ 41,00']);
  expect(balcao.enviados).toEqual([]);
  loja.desvios.produtos = { json: [produto(4, 'X-salada', 1, 1900), produto(3, 'X-bacon duplo', 1, 3000)] };
  api.respostas['/api/produtos/mais-vendidos'] = { json: [4, 3] }; // the products come again after a sale, and stay in the same places
  await tocar(page, 'Pix', { certo: pago(48, 'Pix') });
  await expect(blocos(page)).toHaveText(['X-bacon duploR$ 30,00', 'X-saladaR$ 19,00']);
});
