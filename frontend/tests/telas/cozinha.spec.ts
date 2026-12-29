import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { abrirPronta, botao, conferirTela, segurar, teclar, titulo } from './cadastro';
import { emRgb } from './regras';
import { DONO, recusa, sair, SESSAO, test as base, type Resposta } from './simulacao';

declare global { interface Window { saida: AudioContext; notas: number; ditos: string[]; presas: number } }
const AGORA = new Date('2026-12-28T15:42:00Z'); // 12:42 in Brasília
const COZINHA = { ...SESSAO, perfil: 'cozinha' };
const TEMA = readFileSync('src/styles/theme.css', 'utf8');
const cor = (nome: string) => emRgb(new RegExp(`--color-${nome}: (#\\w{6})`).exec(TEMA)![1]!);
const ESCURAS = [...TEMA.matchAll(/--color-(?:on-)?kitchen-[\w-]+: (#\w{6})/g)].map(([, codigo]) => emRgb(codigo!));
const VAZIA = 'Nenhum pedido para preparar. O próximo aparece aqui.';
const SAIU = 'Cancelado ou já entregue. Não prepare mais.';

const item = (nome: string, unidades = 1, escolhas = {}) => ({ nome, unidades, remocoes: [] as string[], adicionais: [] as string[], observacao: '', ...escolhas });
/** What the API sends to the owner: the money, the phone and the address come along, and the kitchen shows none of them. */
const pedido = (numero: number, minutos: number, itens: ReturnType<typeof item>[], quem = {}) => ({
  id: 1000 + numero, numero, tipo: 'balcao', nome: '', mesa: null as string | null, preparo: 'na_fila', minutos, atrasado: minutos >= 15, itens,
  total_centavos: 5150, pagamento: 'a_receber', telefone: '43999990000', endereco: { logradouro: 'Rua das Flores', numero: '77' }, ...quem,
});
const QUATRO = [
  pedido(43, 17, [item('X-tudo', 1, { remocoes: ['sem milho'] }), item('Batata frita média')], { tipo: 'entrega', nome: 'Maria Lima' }),
  pedido(46, 8, [item('X-salada', 2, { remocoes: ['sem cebola', 'com limão'], adicionais: ['Bacon extra'], observacao: 'bem passado' }), item('Suco de laranja')], { tipo: 'retirada', nome: 'João' }),
  pedido(47, 3, [item('Misto quente')], { mesa: '4' }),
  pedido(48, 0, [item('X-bacon', 12)]),
];

/** The queue of the API, with a memory of its own: a reading is what it was when it was asked. `desvios` changes the next answers: a refusal, a lost connection (null), one that is held, or something that is recorded and whose answer is lost. */
type Cozinha = { fila: ReturnType<typeof pedido>[]; leituras: number; enviados: string[]; desvios: Record<string, Resposta | Promise<Resposta | undefined> | 'gravou e caiu' | undefined> };
const test = base.extend<{ cozinha: Cozinha }>({
  hasTouch: true, timezoneId: 'Asia/Tokyo', // the hour is always the one of Brasília
  cozinha: [async ({ context, page }, usar) => {
    const cozinha: Cozinha = { fila: structuredClone(QUATRO), leituras: 0, enviados: [], desvios: {} };
    await page.clock.install({ time: AGORA });
    // The sound of the browser itself, which starts off as in a tab that nobody touched. `notas` counts what was played.
    await page.addInitScript(() => {
      window.notas = 0;
      window.AudioContext = class extends AudioContext { constructor() { super(); window.saida = this; void this.suspend(); } };
      const { start } = AudioScheduledSourceNode.prototype;
      AudioScheduledSourceNode.prototype.start = function (quando) { window.notas += 1; start.call(this, quando); };
    });
    await context.route(/\/api\/(fila|pedidos\/\d+\/(desfazer-)?pronto)$/, async (rota) => {
      const [, caminho = '', id] = /api\/(?:pedidos\/)?((\d*).*)$/.exec(new URL(rota.request().url()).pathname)!;
      const responder = (): Resposta => {
        const qual = cozinha.fila.find((cada) => cada.id === Number(id));
        if (!qual) return recusa(409, 'Este pedido foi cancelado, e nada mudou');
        return { json: Object.assign(qual, { preparo: caminho.endsWith('/pronto') ? 'pronto' : 'na_fila' }) };
      };
      const lida = structuredClone(cozinha.fila).sort((um, outro) => Number(outro.preparo === 'pronto') - Number(um.preparo === 'pronto'));
      if (id) cozinha.enviados.push(caminho);
      else cozinha.leituras += 1;
      const desvio = cozinha.desvios[caminho];
      const trocada = desvio === 'gravou e caiu' ? (responder(), null) : await desvio;
      const resposta = trocada === undefined ? (id ? responder() : { json: lida }) : trocada;
      return resposta ? rota.fulfill(resposta) : rota.abort();
    });
    await usar(cozinha);
  }, { auto: true }],
});

const cartoes = (page: Page) => page.getByRole('article');
const cartao = (page: Page, numero: number) => page.getByRole('article', { name: `Pedido ${numero}`, exact: true });
const numeros = (page: Page, ...quais: number[]) => expect(cartoes(page).getByRole('heading')).toHaveText(quais.map((numero) => `Pedido ${numero}`));
const lugares = (page: Page) => cartoes(page).evaluateAll((todos) => todos.map((cada) => JSON.stringify(cada.getBoundingClientRect())));
const notas = (page: Page) => page.evaluate(() => window.notas);
const borda = (page: Page, numero: number) => cartao(page, numero).evaluate((el) => getComputedStyle(el).borderTopColor);
/** What the foot says about the orders out of sight. */
const fora = (page: Page) => page.locator('.kitchen > p.text-center').first();
const lista = (page: Page) => page.locator('.kitchen > .overflow-y-auto');
/** The cards that begin in sight and whose button is not whole in it. */
const semBotao = (page: Page) => lista(page).evaluate((el) => {
  const { top, bottom } = el.getBoundingClientRect();
  return [...el.querySelectorAll('article')].filter((cada) => { const { y } = cada.getBoundingClientRect(); return y >= top - 1 && y < bottom - 1 && cada.querySelector('button')!.getBoundingClientRect().bottom > bottom; }).map((cada) => cada.textContent);
});
const semConexao = (page: Page) => page.getByRole('alert').filter({ hasText: 'Sem conexão' });
const cancelar = (cozinha: Cozinha, numero: number) => { cozinha.fila = cozinha.fila.filter((cada) => cada.numero !== numero); };
/** Lets the page deal with every answer already given: this call goes out after them. */
const assentar = (page: Page) => page.evaluate(() => fetch('/api/eu').then(() => {}, () => {}));
/** The clock only moves here. In 3 seconds there is always one reading. */
const passar = (page: Page, ms: number) => page.clock.runFor(ms).then(() => assentar(page));
const abrir = async (page: Page, quem = COZINHA) => {
  await abrirPronta(page, '/cozinha', quem);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 10_000));
  await passar(page, 1000); // everything has been in its place for a while
};
/** The tab is hidden or comes back, as far as the page knows. */
const esconder = (page: Page, hidden: boolean) => page.evaluate((value) => { Object.defineProperty(document, 'hidden', { configurable: true, value }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
/** The tab comes back, so the screen reads at once and no time goes by. */
const lerAgora = (page: Page) => esconder(page, false).then(() => assentar(page));
/** A finger that touches again and again the place where this button is now, whatever comes to be there. */
const dedoEm = async (page: Page, numero: number, nome: string) => {
  const { x, y, width, height } = (await botao(cartao(page, numero), nome).boundingBox())!;
  return () => page.touchscreen.tap(x + width / 2, y + height / 2).then(() => assentar(page));
};
/** Touches a button of a card, which then shows something else. Twice, as a finger in a hurry does: it counts once. */
const tocar = async (page: Page, numero: number, nome: string, depois: string) => {
  await botao(cartao(page, numero), nome).dblclick();
  await expect(cartao(page, numero).getByText(depois)).toBeVisible();
  await assentar(page);
};
/** The rules of the design and only the colors of the dark palette. Part of the check waits for timers, and the clock is stopped: it moves one thousandth at a time until the check ends. */
const conferir = async (page: Page) => {
  let falta = true;
  const andar = async () => { while (falta) await page.clock.runFor(1).catch(() => {}); }; // the check opens and closes a page of its own, and the clock is of all of them
  await Promise.all([conferirTela(page, page.locator('body'), []).finally(() => { falta = false; }), andar()]);
  expect(await page.locator('.kitchen').evaluate((tela, escuras) => {
    const cores = [tela, ...tela.querySelectorAll('*')].map((el) => getComputedStyle(el)).flatMap((estilo) => [estilo.color, estilo.backgroundColor, estilo.borderTopColor, estilo.borderBottomColor]);
    return [...new Set(cores)].filter((cada) => cada !== 'rgba(0, 0, 0, 0)' && !escuras.includes(cada));
  }, ESCURAS), 'cores fora da paleta escura').toEqual([]);
};

for (const width of [1366, 1024]) {
  const porLinha = width === 1366 ? 4 : 3;
  test(`em ${width} px, com poucos pedidos e sem nenhum, a tela cumpre as regras do design na paleta escura e cabe sem rolar`, async ({ page, cozinha }) => {
    await page.setViewportSize({ width, height: 768 });
    const cabe = async () => expect(await lista(page).evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
    cozinha.fila = cozinha.fila.slice(0, porLinha);
    await abrir(page);
    await conferir(page);
    await cabe();
    if (width === 1366) await page.screenshot({ path: '../docs/telas/cozinha.png', animations: 'disabled' });
    cozinha.fila = [];
    await page.reload();
    await expect(page.getByText(VAZIA)).toBeVisible();
    await cabe();
    await conferir(page);
  });

  test(`em ${width} px, um pedido grande rola dentro do cartão e diz isso, e o "Pronto" de todos os que estão à vista fica ao alcance`, async ({ page, cozinha }) => {
    await page.setViewportSize({ width, height: 768 });
    const cheio = item('X-salada', 1, { remocoes: ['sem cebola'], adicionais: ['Bacon extra'], observacao: 'bem passado' });
    cozinha.fila = [pedido(101, 9, [item('X-tudo')]), pedido(102, 8, Array(6).fill(cheio)), pedido(103, 3, Array.from({ length: 50 }, (_, i) => item(`Lanche ${i + 1}`))), pedido(104, 1, [item('Suco')])];
    await abrir(page);
    expect(await semBotao(page)).toEqual([]);
    await expect(fora(page)).toHaveText(width === 1366 ? [] : ['Mais 1 pedido embaixo']);
    await expect(page.getByText(/^\d+ itens\. Role para ver todos\.$/)).toHaveText(['6 itens. Role para ver todos.', '50 itens. Role para ver todos.']);
    await cartao(page, 103).getByText('Lanche 50').scrollIntoViewIfNeeded();
    await expect(cartao(page, 103).getByText('Lanche 50')).toBeInViewport();
    await conferir(page);
    // At the end of the items, the finger does not take the whole list to the next row.
    await expect(cartao(page, 103).getByRole('list')).toHaveCSS('overscroll-behavior-y', 'contain');
    await tocar(page, 103, 'Pronto', 'Desfazer');
    expect(cozinha.enviados).toEqual(['1103/pronto']);
  });

  test(`em ${width} px, com 20 pedidos, a tela rola uma linha por vez e diz quantos há acima e embaixo, e cada estado do cartão cumpre as regras do design`, async ({ page, cozinha }) => {
    await page.setViewportSize({ width, height: 768 });
    cozinha.fila = Array.from({ length: 20 }, (_, i) => ({ ...structuredClone(QUATRO[i % 4]!), id: 2000 + i, numero: 100 + i, nome: i % 3 ? '' : 'Associação dos Moradores do Jardim das Laranjeiras' }));
    await abrir(page);
    await expect(fora(page)).toHaveText(`Mais ${20 - porLinha} pedidos embaixo`);
    await lista(page).evaluate((el) => { el.scrollTop = 500; }); // wherever the finger lets it go, it stops at a whole row
    await expect(fora(page)).toHaveText(`${porLinha} pedidos mais antigos acima · Mais ${20 - 2 * porLinha} pedidos embaixo`);
    expect(await semBotao(page)).toEqual([]);
    await cartoes(page).last().scrollIntoViewIfNeeded();
    await expect(fora(page)).toHaveText(`${width === 1366 ? 16 : 18} pedidos mais antigos acima`);
    // Every state at once: one marked, one that could not be marked, two that somebody cancelled, in sight and out of it, one that has just arrived, and no connection.
    await passar(page, 700);
    await tocar(page, 119, 'Pronto', 'Desfazer');
    cozinha.desvios['2018/pronto'] = null;
    await tocar(page, 118, 'Pronto', 'Não foi marcado.');
    for (const numero of [116, 102]) cancelar(cozinha, numero);
    cozinha.fila.push(pedido(120, 0, [item('Misto quente')], { id: 2020 }));
    await lerAgora(page);
    cozinha.desvios.fila = null;
    await lerAgora(page);
    await expect(semConexao(page)).toBeVisible();
    for (const [numero, texto] of [[119, 'Desfazer'], [118, 'Não foi marcado.'], [116, SAIU], [120, 'novo'], [100, 'atrasado']] as const) await expect(cartao(page, numero)).toContainText(texto);
    await expect(page.getByText('fora da vista')).toHaveText(`Cancelado ou já entregue, fora da vista: ${width === 1366 ? 'pedido 102' : 'pedidos 102 e 116'}.`);
    await conferir(page);
  });
}

test('um cartão por pedido na fila, do mais antigo para o mais novo, com o que tirar, o que acrescentar e a observação, grande e sem preço, telefone nem endereço', async ({ page, cozinha }) => {
  // The number starts again each day, so number 1 is newer than 48. What is ready is not of the kitchen any more.
  cozinha.fila.unshift(pedido(1, 0, [item('Misto quente')], { id: 3001 }), pedido(40, 30, [item('X-tudo')], { preparo: 'pronto' }));
  for (const quem of [COZINHA, DONO]) {
    await abrir(page, quem);
    await expect(cartoes(page)).toHaveText([
      'Pedido 43Entrega · Maria Lima17 min, atrasado1xX-tudosem milho1xBatata frita médiaPronto',
      'Pedido 46Retirada · João8 min2xX-saladasem cebolacom limãomais Bacon extra“bem passado”1xSuco de laranjaPronto',
      'Pedido 47Balcão · Mesa 43 min1xMisto quentePronto', 'Pedido 48Balcão0 min12xX-baconPronto', 'Pedido 1Balcão0 min1xMisto quentePronto',
    ]);
    await expect(page.locator('body')).not.toContainText(/R\$|51,50|99999|Flores/);
  }
  expect([await borda(page, 43), await borda(page, 46)]).toEqual([cor('kitchen-late'), cor('kitchen-border')]);
  for (const [texto, nome, tamanho] of [['17 min, atrasado', 'late', 22], ['8 min', 'muted', 22], ['sem cebola', 'danger', 22], ['com limão', 'text', 22], ['mais Bacon extra', 'ready', 22], ['“bem passado”', 'text', 22], ['X-salada', 'text', 28], ['Pedido 43', 'text', 44]] as const) {
    const estilo = await page.getByRole('main').getByText(texto).last().evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).fontSize]);
    expect(estilo, texto).toEqual([cor(`kitchen-${nome}`), `${tamanho}px`]);
  }
});

test('"Pronto" ocupa a largura do cartão e vai uma vez só; "Desfazer" fica 5 segundos no lugar, e nem o toque duplo nem o que já vinha marcam o cartão seguinte', async ({ page, cozinha }) => {
  await abrir(page);
  const antes = await lugares(page);
  const [doBotao, doCartao] = [(await botao(cartao(page, 46), 'Pronto').boundingBox())!, (await cartao(page, 46).boundingBox())!];
  expect([doBotao.height, Math.round(doCartao.width - doBotao.width)]).toEqual([64, 34]); // 16 px of padding and 1 px of border on each side
  const tocarAli = await dedoEm(page, 46, 'Pronto');
  const soltar = segurar(cozinha.desvios, '1046/pronto');
  for (let i = 0; i < 2; i += 1) await tocarAli();
  cozinha.fila[1]!.preparo = 'pronto'; // recorded, and a reading knows it before the answer of the touch arrives
  await passar(page, 3000);
  soltar();
  await expect(cartao(page, 46)).toHaveText(/^Pedido 46Retirada · João.*pronto.*Desfazer$/);
  await expect(cartao(page, 46).getByText('X-salada')).toBeHidden();
  await tocarAli();
  await passar(page, 4900);
  expect(await lugares(page)).toEqual(antes);
  await passar(page, 100);
  await numeros(page, 43, 47, 48);
  await tocarAli(); // it was meant for the order that was there
  await passar(page, 700);
  expect(cozinha.enviados).toEqual(['1046/pronto']);
  await tocarAli();
  await expect(botao(cartao(page, 47), 'Desfazer')).toBeVisible();
  expect(cozinha.enviados).toEqual(['1046/pronto', '1047/pronto']);
  await expect(page.getByText('2 pedidos,')).toBeVisible();
});

test('com a lista rolada, o toque que já vinha não marca o pedido que veio para debaixo do dedo, e o relógio que volta atrás não cala o botão', async ({ page, cozinha }) => {
  cozinha.fila = Array.from({ length: 9 }, (_, i) => pedido(101 + i, 1, [item('Misto quente')]));
  await abrir(page);
  await cartao(page, 109).scrollIntoViewIfNeeded();
  await expect(fora(page)).toHaveText('8 pedidos mais antigos acima');
  const tocarAli = await dedoEm(page, 109, 'Pronto');
  await tocarAli(); // the list has just moved
  await passar(page, 700);
  expect(cozinha.enviados).toEqual([]);
  await tocarAli();
  await passar(page, 5000);
  await expect(cartao(page, 105)).toBeInViewport(); // the last row is gone, and the one before it came down
  await tocarAli();
  await passar(page, 700);
  expect(cozinha.enviados).toEqual(['1109/pronto']);
  await page.clock.setSystemTime(AGORA);
  await tocarAli();
  expect(cozinha.enviados).toEqual(['1109/pronto', '1105/pronto']);
});

test('o pedido que chega ao fim da fila não tira da vista os mais antigos, mesmo depois de um toque fora dos botões', async ({ page, cozinha }) => {
  cozinha.fila = Array.from({ length: 12 }, (_, i) => pedido(101 + i, 1, [item('Misto quente', 1, i ? {} : { observacao: 'bem passado '.repeat(40) })]));
  await abrir(page);
  await expect(page.getByText('Role para ver')).toHaveText('Item comprido. Role para ver tudo.');
  await cartao(page, 102).getByText('Misto quente').tap(); // nothing has the focus now
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  cozinha.fila.push(pedido(113, 0, [item('Suco')]));
  await passar(page, 3000);
  await expect(cartoes(page)).toHaveCount(13);
  expect(await lista(page).evaluate((el) => el.scrollTop)).toBe(0);
  await expect(fora(page)).toHaveText('Mais 9 pedidos embaixo');
});

test('com vários marcados, o "Desfazer" que vem para debaixo do dedo não desfaz outro pedido', async ({ page, cozinha }) => {
  await abrir(page);
  for (const numero of [43, 46, 47]) {
    await tocar(page, numero, 'Pronto', 'Desfazer');
    await passar(page, 800);
  }
  const desfazerO46 = await dedoEm(page, 46, 'Desfazer');
  await passar(page, 2600);
  await numeros(page, 46, 47, 48);
  await desfazerO46();
  expect(cozinha.enviados).toEqual(['1043/pronto', '1046/pronto', '1047/pronto']);
  await passar(page, 700);
  await desfazerO46(); // the 47 has been there for a while
  expect(cozinha.enviados.at(-1)).toBe('1047/desfazer-pronto');
});

test('desfeito, o cartão volta inteiro no mesmo lugar, e marcar de novo dá outros 5 segundos', async ({ page, cozinha }) => {
  await abrir(page);
  const antes = await lugares(page);
  await tocar(page, 43, 'Pronto', 'Desfazer');
  await passar(page, 3000);
  await tocar(page, 43, 'Desfazer', 'X-tudo');
  expect(await lugares(page)).toEqual(antes);
  await passar(page, 1000);
  await tocar(page, 43, 'Pronto', 'Desfazer');
  await passar(page, 4900); // the first 5 seconds are over
  await numeros(page, 43, 46, 47, 48);
  await passar(page, 100);
  await numeros(page, 46, 47, 48);
  expect(cozinha.enviados).toEqual(['1043/pronto', '1043/desfazer-pronto', '1043/pronto']);
});

test('o que falhou diz que não foi feito e continua ali; o que foi gravado sem resposta aparece como ficou de verdade', async ({ page, cozinha }) => {
  await abrir(page);
  cozinha.desvios = { '1043/pronto': null, '1046/pronto': 'gravou e caiu', '1046/desfazer-pronto': null };
  await tocar(page, 43, 'Pronto', 'Não foi marcado. Toque de novo.');
  await tocar(page, 46, 'Pronto', 'Desfazer');
  await passar(page, 4000);
  await tocar(page, 46, 'Desfazer', 'Não foi desfeito. Toque de novo.');
  await passar(page, 4900); // trying again has its own 5 seconds
  cozinha.desvios = { '1046/desfazer-pronto': 'gravou e caiu' };
  await tocar(page, 46, 'Desfazer', 'X-salada');
  await tocar(page, 43, 'Pronto', 'Desfazer');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await numeros(page, 43, 46, 47, 48);
  // The API says why it refused.
  await passar(page, 700);
  cancelar(cozinha, 43);
  await tocar(page, 43, 'Desfazer', 'Não foi desfeito. Este pedido foi cancelado, e nada mudou');
  await expect(cartao(page, 43).getByRole('alert')).toHaveCount(1);
});

test('pedido novo toca uma vez, fica com a borda verde por 3 segundos e é dito ao leitor de tela, que não ouve a lista a cada leitura', async ({ page, cozinha }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await abrir(page);
  await botao(page, 'Ligar som').tap();
  await expect(page.getByText('Som ligado')).toBeVisible();
  await expect(botao(page, 'Ligar som')).toHaveCount(0);
  await expect(titulo(page)).toBeFocused();
  await expect.poll(() => notas(page), 'ligar toca, para a pessoa ouvir').toBe(2);
  // From now on, whatever a screen reader follows.
  await page.evaluate(() => {
    window.ditos = [];
    const ouvir = ({ target }: MutationRecord) => (target instanceof Element ? target : target.parentElement)?.closest('[role="status"], [role="alert"], [aria-live]')?.textContent ?? [];
    new MutationObserver((mudancas) => window.ditos.push(...mudancas.flatMap(ouvir))).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const ditos = () => page.evaluate(() => window.ditos);
  cozinha.fila = cozinha.fila.map((cada) => ({ ...cada, minutos: cada.minutos + 1 }));
  for (let i = 0; i < 3; i += 1) await passar(page, 3000);
  await expect(cartao(page, 47)).toContainText('4 min');
  expect([await notas(page), await ditos()]).toEqual([2, []]);
  cozinha.fila.push(pedido(49, 0, [item('X-tudo')]), pedido(50, 0, [item('X-tudo')]));
  await lerAgora(page);
  await expect(cartao(page, 49)).toContainText('0 min, novo');
  await passar(page, 2900);
  expect([await borda(page, 49), await borda(page, 48), await notas(page), await ditos()]).toEqual([cor('kitchen-ready'), cor('kitchen-border'), 4, ['Chegaram os pedidos 49 e 50']]);
  await passar(page, 100);
  await expect(cartao(page, 49)).not.toContainText('novo');
  expect([await borda(page, 49), await notas(page)]).toEqual([cor('kitchen-border'), 4]);
  // Hidden, this screen goes on: nobody loses an order because of another tab.
  await esconder(page, true);
  cozinha.fila.push(pedido(51, 0, [item('X-tudo')]));
  await passar(page, 3000);
  await expect.poll(() => notas(page)).toBe(6);
  expect((await ditos()).at(-1)).toBe('Chegou o pedido 51');
});

test('com o som desligado um pedido novo não toca nem se acumula, e num aparelho sem som a tela diz isso e continua', async ({ page, cozinha }) => {
  const erros: Error[] = [];
  page.on('pageerror', (erro) => erros.push(erro));
  await abrir(page);
  cozinha.fila.push(pedido(49, 0, [item('X-tudo')]));
  await passar(page, 3000);
  await expect(cartao(page, 49)).toBeVisible();
  expect(await notas(page)).toBe(0);
  // It fails when it plays, it refuses to start, and it does not exist.
  for (const [antes, depois, frase, estragar] of [
    [1, 0, 'Este aparelho não toca som', () => { AudioScheduledSourceNode.prototype.start = () => { throw new Error('sem saída de som'); }; }],
    [1, 1, 'Som desligado', () => { AudioContext.prototype.resume = () => Promise.reject(new Error('em outra chamada')); }],
    [0, 0, 'Este aparelho não toca som', () => { Reflect.deleteProperty(window, 'AudioContext'); }],
  ] as const) {
    await page.addInitScript(estragar);
    await page.reload();
    await expect(cartoes(page)).toHaveCount(5);
    await expect(page.getByText('novo')).toHaveCount(0); // what was already there is not news
    if (antes) await botao(page, 'Ligar som').tap();
    await assentar(page);
    await expect(page.getByText(frase)).toBeVisible();
    await expect(botao(page, 'Ligar som')).toHaveCount(depois);
  }
  expect(erros).toEqual([]);
});

test('o que outro aparelho marcou sai, o que ele desfez volta ao lugar sem som, e o cancelado avisa até alguém tirar', async ({ page, cozinha }) => {
  await abrir(page);
  await botao(page, 'Ligar som').tap();
  const antes = await lugares(page);
  const mudar = async (preparo: string) => { cozinha.fila[1]!.preparo = preparo; await passar(page, 3000); };
  await mudar('pronto');
  await numeros(page, 43, 47, 48);
  await mudar('na_fila');
  await numeros(page, 43, 46, 47, 48);
  expect([await notas(page), await borda(page, 46), await lugares(page)]).toEqual([2, cor('kitchen-border'), antes]);
  await passar(page, 1000);
  await tocar(page, 46, 'Pronto', 'Desfazer');
  await mudar('na_fila'); // marked here and undone there
  const ali = (await botao(cartao(page, 46), 'Pronto').boundingBox())!;
  cancelar(cozinha, 46);
  await passar(page, 60_000);
  await expect(cartao(page, 46).getByRole('alert')).toHaveText(SAIU);
  await expect(cartao(page, 46).getByText('X-salada')).toBeVisible(); // what to take off the grill
  expect(await borda(page, 46)).toBe(cor('kitchen-danger'));
  await botao(cartao(page, 46), 'Tirar da tela').tap();
  await passar(page, 1000);
  // "Tirar da tela" takes the place of "Pronto": a touch that was on its way does not send the notice away.
  cancelar(cozinha, 47);
  await lerAgora(page);
  await expect(cartao(page, 47).getByRole('alert')).toHaveText(SAIU);
  await page.touchscreen.tap(ali.x + 100, ali.y + 30);
  await numeros(page, 43, 47, 48);
  expect(cozinha.enviados).toEqual(['1046/pronto']);
});

test('sem conexão, a tela diz há quanto tempo está parada, em letras grandes e sem apagar os cartões, e volta sozinha', async ({ page, cozinha }) => {
  await abrir(page);
  await lerAgora(page); // the count starts here
  cozinha.desvios.fila = null;
  await passar(page, 12_000);
  await expect(semConexao(page)).toHaveText('Sem conexão com o sistema.'); // what is read aloud does not change each second
  const parada = page.getByText('Pedidos novos não aparecem até a conexão voltar.');
  await expect(parada).toHaveText(/^A tela está parada há 1[12] s\./);
  await expect(parada).toHaveCSS('font-size', '28px');
  await passar(page, 120_000);
  await expect(parada).toHaveText(/^A tela está parada há 2 min\./);
  await numeros(page, 43, 46, 47, 48);
  await expect(page.getByText('4 pedidos, 12:44')).toBeVisible();
  cozinha.fila.push(pedido(49, 0, [item('X-tudo')]));
  cozinha.desvios = {};
  await passar(page, 3000);
  await numeros(page, 43, 46, 47, 48, 49);
  await expect(semConexao(page)).toHaveCount(0);
  await botao(cartao(page, 43), 'Pronto').tap(); // the notice is gone and every button came down: too soon
  await assentar(page);
  expect(cozinha.enviados).toEqual([]);
  // It also opens without a connection, and says so.
  cozinha.desvios.fila = recusa(500, 'Erro');
  await page.reload();
  await expect(parada).toHaveText(/^A tela está parada há \d s\./);
  for (const frase of [VAZIA, 'Carregando…']) await expect(page.getByText(frase)).toHaveCount(0);
  segurar(cozinha.desvios, 'fila');
  await page.reload();
  await expect(page.getByText('Carregando…')).toBeVisible();
});

test('uma resposta atrasada não troca a mais nova, e uma API lenta ainda atualiza a tela', async ({ page, cozinha }) => {
  await abrir(page);
  const pedir = async () => { const soltar = segurar(cozinha.desvios, 'fila'); await passar(page, 3000); return () => { soltar(); return assentar(page); }; };
  const velha = await pedir();
  cozinha.desvios = {};
  cozinha.fila[0]!.preparo = 'pronto';
  const { leituras } = cozinha;
  await passar(page, 3000);
  expect(cozinha.leituras).toBe(leituras); // no other is asked while one does not come: with the API stuck they would pile up
  await velha();
  await passar(page, 3000);
  await numeros(page, 46, 47, 48);
  // Each answer takes longer than the 3 seconds, and even so each one counts.
  cozinha.fila.push(pedido(49, 0, [item('X-tudo')]));
  const [lenta, maisLenta] = [await pedir(), await pedir()];
  await lenta();
  await numeros(page, 46, 47, 48, 49);
  await maisLenta();
  // A reading asked before the touch does not undo it.
  const deAntes = await pedir();
  segurar(cozinha.desvios, 'fila'); // the one asked after it takes long
  await tocar(page, 48, 'Pronto', 'Desfazer');
  await deAntes();
  await expect(botao(cartao(page, 48), 'Desfazer')).toBeVisible();
});

test('para quem é da cozinha a tela ocupa tudo, com o nome da loja e "Sair"; o dono e o atendente continuam com o menu', async ({ page, cozinha }) => {
  const menu = page.getByRole('navigation', { name: 'Principal' });
  await abrir(page);
  expect(await page.locator('.kitchen').boundingBox()).toEqual({ x: 0, y: 0, width: 1366, height: 768 });
  await expect(menu).toHaveCount(0);
  await expect(page.getByText(SESSAO.loja)).toBeVisible();
  // Any other address keeps the menu, which is the way back.
  await page.goto('/caixa');
  await menu.getByRole('link', { name: 'Cozinha' }).tap();
  await expect(titulo(page)).toHaveText('Cozinha');
  await sair(page).tap();
  await expect(page).toHaveURL('/entrar');
  const { leituras } = cozinha;
  await passar(page, 6000);
  expect([cozinha.leituras, await page.evaluate(() => window.saida.state)], 'fora da tela ninguém pergunta nem segura o som').toEqual([leituras, 'closed']);
  for (const perfil of ['dono', 'atendente']) {
    await abrir(page, { ...SESSAO, perfil });
    await expect(menu.getByRole('link', { name: 'Cozinha' })).toHaveAttribute('aria-current', 'page');
    for (const umaVez of [page.getByText(SESSAO.loja), sair(page)]) await expect(umaVez).toHaveCount(1);
  }
});

test('só com o teclado, o foco fica no cartão que mudou e vai para o título quando ele sai', async ({ page, cozinha }) => {
  await abrir(page);
  await botao(cartao(page, 43), 'Pronto').press('Enter');
  const numero = cartao(page, 43).getByRole('heading');
  await expect(numero).toBeFocused();
  await expect(numero).toHaveAccessibleDescription('pronto');
  await teclar(page, 'Enter', 'Tab'); // Enter pressed twice undoes nothing
  await expect(botao(cartao(page, 43), 'Desfazer')).toBeFocused();
  await passar(page, 5000);
  await numeros(page, 46, 47, 48);
  await expect(titulo(page)).toBeFocused();
  expect(cozinha.enviados).toEqual(['1043/pronto']);
});

test('a tela não deixa o aparelho dormir, pede de novo quando a aba volta, e sem esse recurso, ou negado, nada quebra', async ({ page }) => {
  const erros: Error[] = [];
  page.on('pageerror', (erro) => erros.push(erro));
  for (const modo of ['permitido', 'negado', 'não existe']) {
    await page.addInitScript((qual) => {
      const request = async () => {
        if (qual === 'negado' || document.hidden) throw new DOMException('Negado', 'NotAllowedError');
        window.presas += 1;
        return { release: async () => { window.presas -= 1; } };
      };
      window.presas = 0;
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: qual === 'não existe' ? undefined : { request } });
    }, modo);
    const presas = (quantas: number) => expect.poll(() => page.evaluate(() => window.presas), modo).toBe(modo === 'permitido' ? quantas : 0);
    await abrir(page);
    await presas(1);
    await page.evaluate(() => { window.presas = 0; }); // the browser lets it go when the tab is hidden
    await esconder(page, true);
    await lerAgora(page);
    await presas(1);
    await sair(page).tap();
    await presas(0); // out of this screen, the machine may sleep
  }
  expect(erros).toEqual([]);
});

test('as outras telas que se atualizam sozinhas param com a aba escondida, leem de novo quando ela volta e, sem resposta, guardam a última', async ({ page, cozinha }) => {
  await page.goto('/entrar');
  await page.evaluate("import('/tests/telas/repetir.tsx')");
  await expect(page.getByText('4 pedidos')).toBeVisible();
  await page.clock.pauseAt(new Date(AGORA.getTime() + 30_000));
  await esconder(page, true);
  await assentar(page);
  const { leituras } = cozinha;
  await passar(page, 9000);
  expect(cozinha.leituras).toBe(leituras);
  await lerAgora(page);
  expect(cozinha.leituras).toBe(leituras + 1);
  cozinha.desvios.fila = null;
  await passar(page, 3000);
  await expect(page.getByText('4 pedidos, sem resposta')).toBeVisible();
});
