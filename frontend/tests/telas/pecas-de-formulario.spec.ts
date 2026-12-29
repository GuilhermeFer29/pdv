import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { abrirTela, conferirRegrasDoDesign, emRgb } from './regras';

// DESIGN.md is read here the same way as in pecas-de-cadastro.spec.ts: a test file cannot import another one.
const DESIGN = readFileSync('../DESIGN.md', 'utf8');
const DE_LETRA = { textColor: 'color', fontSize: 'font-size', fontWeight: 'font-weight' };
const DE_COR = { backgroundColor: 'background-color', textColor: 'color' };
const NO_CSS: Record<string, string> = { ...DE_LETRA, ...DE_COR, rounded: 'border-radius', height: 'height', padding: 'padding-left' };
// DESIGN.md writes a border as a line: the color is the background of the line and the width is its height.
const DE_BORDA = { backgroundColor: 'border-color', height: 'border-width' };
// How far the focus outline goes: its width and its distance, from "Formulários e janelas".
const CONTORNO = DESIGN.match(/contorno de (\d+) px em `text`, com (\d+) px/)!.slice(1).map(Number).reduce((a, b) => a + b);

/** One block of the front matter of DESIGN.md, such as "colors" or "text-field", as names and values. */
function bloco(nome: string): Record<string, string> {
  const [, linhas] = DESIGN.match(new RegExp(`^ *${nome}:\\n((?: +[\\w-]+: ".*"\\n)+)`, 'm')) ?? [];
  if (!linhas) throw new Error(`O DESIGN.md não tem o bloco ${nome}`);
  return Object.fromEntries([...linhas.matchAll(/([\w-]+): "(.*)"/g)].map(([, chave, valor]) => [chave, valor]));
}

/** A value of DESIGN.md the way the browser reports it: "{colors.primary}" becomes "rgb(30, 117, 64)". */
function noNavegador(valor: string): string {
  const [, grupo = '', token = ''] = valor.match(/^\{(\w+)\.([\w-]+)\}$/) ?? [];
  const final = grupo ? (bloco(grupo)[token] ?? '') : valor;
  return final.startsWith('#') ? emRgb(final) : final;
}

/** Compares a piece of the gallery with the measures of a component of DESIGN.md. */
async function conferir(nome: string, peca: Locator, comparar: Record<string, string> = NO_CSS) {
  const componente = bloco(nome);
  const letra = componente.typography ? bloco(componente.typography.replace(/^\{typography\.|\}$/g, '')) : {};
  for (const [medida, valor] of Object.entries({ ...componente, ...letra })) {
    const propriedade = comparar[medida];
    if (propriedade) await expect(peca, `${nome}: ${medida}`).toHaveCSS(propriedade, noNavegador(valor));
  }
}

const grupo = (page: Page, nome: string) => page.getByRole('radiogroup', { name: nome, exact: true });
const opcao = (doGrupo: Locator, nome: string) => doGrupo.getByRole('radio', { name: nome, exact: true });
// The radio covers its label and draws the border; the label has the colors, the letter and the size.
const rotulo = (doGrupo: Locator, nome: string) => doGrupo.locator('label').filter({ hasText: new RegExp(`^${nome}$`) });
const botao = (onde: Page | Locator, nome: string) => onde.getByRole('button', { name: nome, exact: true });
const pagina = (page: Page, titulo: string) => page.getByRole('region', { name: titulo, exact: true });
const mensagem = (page: Page, papel: 'status' | 'alert', texto: string) => page.getByRole(papel).filter({ hasText: texto });
/** The whole notice around its message. */
const aviso = (page: Page, papel: 'status' | 'alert', texto: string) => mensagem(page, papel, texto).locator('../..');
const ladosDe = (peca: Locator) => peca.evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);

/** Neighbours keep 8 px between them, to the side or below. */
async function conferirDistancia(pecas: Locator) {
  const lados = await pecas.evaluateAll((todas) => todas.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
  const juntas = lados.filter((a, i) => lados.slice(i + 1).some((b) => Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom) < 8));
  expect([lados.length > 1, juntas]).toEqual([true, []]);
}

/** The tab is whole inside its row, with room for the focus outline, and the row is inside the screen. */
const conferirInteira = (page: Page, doGrupo: Locator, nome: string) => expect.poll(async () => {
  const [linha, aba] = [await ladosDe(doGrupo.locator('..')), await ladosDe(rotulo(doGrupo, nome))];
  return Math.min(aba.left - linha.left, linha.right - aba.right, aba.top - linha.top, linha.bottom - aba.bottom) >= CONTORNO && linha.left >= 0 && linha.right <= page.viewportSize()!.width;
}, `${nome} inteira`).toBe(true);

test.beforeEach(({ page }) => abrirTela(page, '/galeria'));

test('a galeria, também com o erro, a falha e a página sem dados na tela, cumpre as regras do design e não passa da largura', async ({ page }) => {
  // These three states are there only after a touch, as in a real screen. The fourth alert is the one of TextField.
  for (const nome of ['Salvar usuário', 'Mostrar falha', 'Os dados não vieram']) await botao(page, nome).click();
  await expect(page.getByRole('alert')).toHaveCount(4);
  for (const width of [1366, 1024]) {
    await page.setViewportSize({ width, height: 768 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `largura em ${width} px`).toBeLessThanOrEqual(width);
    await conferirRegrasDoDesign(page);
  }
});

test('cada peça de formulário tem as cores e as medidas do DESIGN.md', async ({ page }) => {
  for (const nome of ['Salvar usuário', 'Mostrar falha']) await botao(page, nome).click();
  const [perfil, produto, filtro, nova] = [grupo(page, 'Perfil do usuário'), grupo(page, 'Categoria do produto'), grupo(page, 'Filtrar por categoria'), pagina(page, 'Nova categoria')];
  const avisos = [['badge-ok', aviso(page, 'status', 'Coca-Cola')], ['badge-low', aviso(page, 'status', 'Pão')], ['badge-out', aviso(page, 'alert', 'O produto')]] as const;
  // [component of DESIGN.md, piece of the gallery, the measures to compare]
  const pecas: [string, Locator, Record<string, string>?][] = [
    ['label', produto.locator('legend'), DE_LETRA],
    ['segmented-option-active', rotulo(produto, 'Lanches')],
    // DESIGN.md has no option that is not chosen: it is a category that is not chosen, with the corner of the chosen option and the border of a field.
    ['category-tab', rotulo(produto, 'Bebidas'), { ...NO_CSS, rounded: '' }],
    ['segmented-option-active', rotulo(produto, 'Bebidas'), { rounded: 'border-radius' }],
    ['field-outline', opcao(produto, 'Bebidas'), DE_BORDA],
    ['field-error', perfil.getByRole('alert'), DE_LETRA],
    ['field-error', opcao(perfil, 'Dono'), { textColor: 'border-color' }],
    ['category-tab-active', rotulo(filtro, 'Todas')],
    ['category-tab', rotulo(filtro, 'Bebidas')],
    // DESIGN.md has no notice: it takes the soft colors of the badge of each state, the letter of the text and the corner of a block.
    ...avisos.flatMap(([selo, peca]): [string, Locator, Record<string, string>][] => [[selo, peca, DE_COR], ['body', peca, DE_LETRA], ['product-tile', peca, { rounded: 'border-radius', padding: 'padding' }]]),
    ['title', nova.getByRole('heading', { level: 1 }), DE_LETRA],
    ['card', nova.locator('footer'), { backgroundColor: 'background-color' }],
    ['divider', nova.locator('footer'), { backgroundColor: 'border-top-color', height: 'border-top-width' }],
  ];
  for (const [nome, peca, comparar] of pecas) await conferir(nome, peca, comparar);
  // The column of the page has the width of "Estrutura da venda", and the footer follows it.
  const [doAlto, doRodape] = [await ladosDe(nova.locator('header')), await ladosDe(nova.locator('footer > div'))];
  expect([doAlto.width, doRodape.left, doRodape.right]).toEqual([Number(DESIGN.match(/uma coluna de até (\d+) px/)?.[1]), doAlto.left, doAlto.right]);
});

test('a opção se escolhe só com o teclado, tem um desenho que as outras não têm, e o erro fica embaixo e ligado ao campo', async ({ page }) => {
  const [perfil, produto] = [grupo(page, 'Perfil do usuário'), grupo(page, 'Categoria do produto')];
  const conferirEscolha = async (escolhida: string) => {
    for (const nome of ['Dono', 'Atendente']) {
      await expect(opcao(perfil, nome), nome).toBeChecked({ checked: nome === escolhida });
      await expect(rotulo(perfil, nome).locator('span > span'), `desenho em ${nome}`).toHaveCount(nome === escolhida ? 1 : 0);
    }
  };
  const conferirErro = async (erro: string) => {
    await expect(perfil).toHaveAttribute('aria-invalid', String(erro !== ''));
    await expect(perfil).toHaveAccessibleDescription(erro);
  };
  await conferirErro('');
  await botao(page, 'Salvar usuário').click();
  await conferirErro('Escolha o perfil do usuário.');
  const [doRotulo, daOpcao, doErro] = [await ladosDe(perfil.locator('legend')), await ladosDe(rotulo(perfil, 'Dono')), await ladosDe(perfil.getByRole('alert'))];
  expect([doRotulo.bottom <= daOpcao.top, daOpcao.bottom <= doErro.top], 'rótulo em cima e erro embaixo').toEqual([true, true]);

  // The focus arrives without choosing. Then the arrows walk and choose, and the whole group is one stop of the Tab key.
  await opcao(perfil, 'Dono').focus();
  await conferirEscolha('');
  await page.keyboard.press('ArrowRight');
  await conferirEscolha('Atendente');
  await expect(opcao(perfil, 'Atendente')).toBeFocused();
  await expect(opcao(perfil, 'Atendente'), 'contorno do foco').toHaveCSS('outline-width', '3px');
  await conferirErro('');
  await page.keyboard.press('ArrowUp');
  await conferirEscolha('Dono');
  await page.keyboard.press('Tab');
  await expect(perfil.locator(':focus')).toHaveCount(0);

  // Options that do not fit go to the next line, inside the field.
  expect(await produto.evaluate((el) => [new Set([...el.querySelectorAll('label')].map((cada) => cada.offsetTop)).size > 1, el.scrollWidth <= el.clientWidth])).toEqual([true, true]);
  await conferirDistancia(produto.locator('label'));
});

test('a linha de categorias rola para o lado e a escolhida sempre aparece inteira', async ({ page }) => {
  const [filtro, daVenda] = [grupo(page, 'Filtrar por categoria'), grupo(page, 'Filtrar a venda por categoria')];
  const linha = filtro.locator('..');
  // The screen says the first option. In the second row the last category is already chosen when the screen opens, and stays whole when the screen gets narrower.
  await expect(daVenda.locator('label').first()).toHaveText('Mais vendidos');
  for (const width of [1366, 1024]) {
    await page.setViewportSize({ width, height: 768 });
    await conferirInteira(page, daVenda, 'Descartáveis');
  }
  // The font that loads after the first drawing changes the width of the tab.
  await rotulo(daVenda, 'Descartáveis').evaluate((el) => { el.style.fontSize = '24px'; });
  await conferirInteira(page, daVenda, 'Descartáveis');

  const nomes = await filtro.locator('label').allTextContents();
  expect([nomes[0], nomes.length]).toEqual(['Todas', 1 + 15]);
  expect(await linha.evaluate((el) => [el.scrollWidth > el.clientWidth, new Set([...el.querySelectorAll('label')].map((aba) => aba.offsetTop)).size]), 'rola, em uma linha só').toEqual([true, 1]);
  await conferirDistancia(filtro.locator('label'));
  await opcao(filtro, 'Todas').focus();
  // To the last one and, with one more key, back to the first.
  for (const nome of [...nomes.slice(1), 'Todas']) {
    await page.keyboard.press('ArrowRight');
    await expect(opcao(filtro, nome)).toBeChecked();
    await conferirInteira(page, filtro, nome);
  }

  // A touch on the piece that shows of a tab brings the rest of it.
  const { right: fim } = await ladosDe(linha);
  const cortada = await filtro.locator('label').evaluateAll((todas, borda) => todas.map((el) => ({ nome: el.textContent!, ...(el.getBoundingClientRect().toJSON() as DOMRect) })).find(({ left, right }) => left < borda && right > borda)!, fim);
  await page.mouse.click((cortada.left + fim) / 2, cortada.top + cortada.height / 2);
  await expect(opcao(filtro, cortada.nome)).toBeChecked();
  await conferirInteira(page, filtro, cortada.nome);

  // Whoever is looking at the other categories is not pulled back when something else changes on the screen, not even when a category arrives.
  await linha.evaluate((el) => { el.scrollLeft = 0; });
  for (const nome of ['Mostrar falha', 'Chegou uma categoria nova']) await botao(page, nome).click();
  await expect(mensagem(page, 'alert', 'O produto')).toBeVisible();
  await expect(filtro.locator('label')).toHaveCount(1 + 16);
  expect(await linha.evaluate((el) => new Promise((pronto) => { requestAnimationFrame(() => requestAnimationFrame(() => pronto(el.scrollLeft))); })), 'dois quadros depois').toBe(0);
  // When the whole list arrives after the choice, the chosen one is brought into view.
  await botao(page, 'As categorias não vieram').click();
  await expect(daVenda.locator('label')).toHaveText(['Mais vendidos']);
  await botao(page, 'Chegou uma categoria nova').click();
  await conferirInteira(page, daVenda, 'Descartáveis');
});

test('o aviso diz o tom em palavra, chega ao leitor de tela quando aparece, com urgência só na falha, e pode ser fechado', async ({ page }) => {
  await expect(mensagem(page, 'alert', 'O produto')).toHaveCount(0);
  await botao(page, 'Mostrar falha').click();
  for (const [nome, papel, outro, texto] of [
    ['sucesso', 'status', 'alert', 'Deu certo. Coca-Cola lata cadastrada.'],
    ['atenção', 'status', 'alert', 'Atenção. Pão de hambúrguer está sem preço.'],
    ['falha', 'alert', 'status', 'Não deu certo. O produto não foi salvo. Toque em Salvar de novo.'],
  ] as const) {
    await expect(mensagem(page, papel, texto)).toHaveText(texto);
    await expect(mensagem(page, outro, texto)).toHaveCount(0);
    const regiao = await mensagem(page, papel, texto).elementHandle();
    await botao(aviso(page, papel, texto), 'Fechar aviso').click();
    await expect(mensagem(page, papel, texto)).toHaveCount(0);
    await botao(page, `Mostrar ${nome}`).click();
    await expect(mensagem(page, papel, texto)).toBeVisible();
    // A polite region is only followed if it was on the page before the words: the one of the closed notice stays and gets the next one. An alert arrives whole.
    expect(await regiao!.evaluate((el) => el.isConnected), nome).toBe(papel === 'status');
  }
  const falha = aviso(page, 'alert', 'O produto');
  await conferirDistancia(falha.getByRole('button'));
  await botao(falha, 'Tentar de novo').click();
  await expect(page.getByText('Vezes em que se tentou de novo: 1')).toBeVisible();
});

test('a página diz que está carregando, oferece tentar de novo quando os dados não vêm, e o título aparece sempre', async ({ page }) => {
  const produtos = pagina(page, 'Produtos');
  const conferirEstado = async (estado: 'carregando' | 'falha' | 'pronta') => {
    await expect(produtos.getByRole('heading', { level: 1 })).toHaveText('Produtos');
    await expect(produtos.getByRole('status').filter({ hasText: 'Carregando…' }), estado).toHaveCount(estado === 'carregando' ? 1 : 0);
    await expect(produtos.getByRole('alert'), estado).toHaveText(estado === 'falha' ? ['Não deu certo. Os produtos não vieram. Veja se a internet está funcionando.'] : []);
    for (const doConteudo of [produtos.getByText('Nenhum produto cadastrado'), botao(produtos, 'Novo produto'), produtos.locator('footer')]) await expect(doConteudo, estado).toHaveCount(estado === 'pronta' ? 1 : 0);
  };
  await conferirEstado('carregando');
  for (const [onde, nome, estado] of [[page, 'Os dados não vieram', 'falha'], [produtos, 'Tentar de novo', 'carregando'], [page, 'Os dados chegaram', 'pronta']] as const) {
    await botao(onde, nome).click();
    await conferirEstado(estado);
  }
});

test('ao lado do menu, a página ocupa toda a largura que sobra, com ou sem os dados', async ({ page }) => {
  const produtos = pagina(page, 'Produtos');
  await page.setViewportSize({ width: 1024, height: 768 });
  // The frame of a real screen, with the menu of the gallery itself: two menus there would confuse the tests of the menu.
  await produtos.evaluate((el) => {
    el.parentElement!.style.cssText = 'position: fixed; inset: 0; display: flex; border: 0';
    el.parentElement!.prepend(document.querySelector('nav')!);
  });
  const menu = parseFloat(bloco('spacing').sidebar ?? '');
  const { left } = await ladosDe(produtos.locator('header'));
  for (const nome of ['Os dados não vieram', 'Cadastrar e buscar de novo', 'Os dados chegaram']) {
    const [daPagina, doAlto] = [await ladosDe(produtos), await ladosDe(produtos.locator('header'))];
    expect([daPagina.left, daPagina.right, daPagina.height, doAlto.left], `antes de ${nome}`).toEqual([menu, 1024, 768, left]);
    await botao(page, nome).press('Enter'); // the frame covers the button
  }
  // With the data, a row of categories wider than the screen does not stretch the page.
  const doRodape = await ladosDe(produtos.locator('footer'));
  expect([doRodape.left, doRodape.right, doRodape.bottom, (await ladosDe(produtos.locator('header'))).left]).toEqual([menu, 1024, 768, left]);
});

test('o aviso da página é o mesmo elemento antes, durante e depois de buscar os dados de novo', async ({ page }) => {
  const produtos = pagina(page, 'Produtos');
  const [carregando, cadastrada] = [produtos.getByRole('status').filter({ hasText: 'Carregando…' }), produtos.getByRole('status').filter({ hasText: 'Esfirra' })];
  await botao(page, 'Os dados chegaram').click();
  await expect(produtos.getByText('Nenhum produto cadastrado')).toBeVisible();
  // The empty regions of the page are marked before any word: a screen reader only follows one that was already there.
  await produtos.getByRole('status').evaluateAll((regioes) => regioes.forEach((el) => el.setAttribute('data-de-antes', '')));
  const conferirAviso = async (quando: string) => {
    await expect(cadastrada, quando).toHaveText('Deu certo. Esfirra de carne cadastrada.');
    await expect(cadastrada, quando).toHaveAttribute('data-de-antes', '');
  };
  await botao(page, 'Cadastrar e buscar de novo').click();
  await expect(carregando).toBeVisible();
  await conferirAviso('durante a busca');
  // Closed and set again while the data does not come, it is there when the data comes, and also when it does not.
  await botao(produtos, 'Fechar aviso').click();
  await expect(cadastrada).toHaveCount(0);
  await botao(page, 'Cadastrar e buscar de novo').click();
  await conferirAviso('escrito durante a busca');
  for (const nome of ['Os dados chegaram', 'Os dados não vieram']) {
    await botao(page, nome).click();
    await expect(carregando).toHaveCount(0);
    await conferirAviso(nome);
  }
});

test('o rodapé da página fica no lugar e o fim do conteúdo aparece inteiro acima dele', async ({ page }) => {
  const nova = pagina(page, 'Nova categoria');
  const [rodape, ultimo] = [nova.locator('footer'), nova.getByRole('radiogroup')];
  await nova.scrollIntoViewIfNeeded();
  const antes = await ladosDe(rodape);
  expect(Math.abs(antes.bottom - (await ladosDe(nova)).bottom), 'rodapé no pé da página').toBeLessThan(1);
  expect((await ladosDe(ultimo)).bottom, 'o conteúdo não cabe de uma vez').toBeGreaterThan(antes.top);
  // With the keyboard, the last field stops above the footer with its outline.
  await nova.getByRole('textbox').last().focus();
  await page.keyboard.press('Tab');
  await expect(opcao(ultimo, 'Sim')).toBeFocused();
  expect((await ladosDe(rotulo(ultimo, 'Sim'))).bottom + CONTORNO).toBeLessThanOrEqual((await ladosDe(rodape)).top);
  await nova.locator('header').hover();
  await page.mouse.wheel(0, 5000);
  await expect.poll(async () => (await ladosDe(ultimo)).bottom - (await ladosDe(rodape)).top, 'fim do conteúdo acima do rodapé').toBeLessThanOrEqual(0);
  await expect(botao(rodape, 'Salvar categoria')).toBeInViewport({ ratio: 1 });
  // What went wrong is seen from the end of a long form and from its start, between the content and the button that was touched, and covers neither.
  await botao(rodape, 'Salvar categoria').click();
  const [naoSalvou, conteudo] = [aviso(page, 'alert', 'A categoria não foi salva'), nova.locator('header').locator('../..')];
  for (const onde of ['fim', 'começo']) {
    await conteudo.evaluate((el, noFim) => { el.scrollTop = noFim ? el.scrollHeight : 0; }, onde === 'fim');
    await expect(naoSalvou, onde).toBeInViewport({ ratio: 1 });
    const [doConteudo, doAviso] = [await ladosDe(conteudo), await ladosDe(naoSalvou)];
    expect([doConteudo.bottom <= doAviso.top, doAviso.bottom <= (await ladosDe(rodape)).top], onde).toEqual([true, true]);
  }
});
