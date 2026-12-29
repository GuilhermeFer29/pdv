import { expect, type Locator, type Page } from '@playwright/test';
import { conferirRegrasDoDesign } from './regras';
import { abrirComSessao, DONO, recusa, SESSAO, test as base, type Resposta } from './simulacao';

export const ATENDENTE = { ...SESSAO, perfil: 'atendente' };
export const SEM_CONEXAO = 'Não foi possível falar com o sistema. Confira a internet e tente de novo.';
export const semSaber = (frase: string) => `Atenção. ${frase} ${SEM_CONEXAO} Nada é lançado duas vezes.`;
export const AGORA = new Date('2026-12-28T22:30:00Z'); // half past seven in the evening in Brasília
const ha = (minutos: number) => new Date(AGORA.getTime() - minutos * 60_000).toISOString();

type Parte = { forma: string; valor_centavos: number; recebido_centavos?: number };
type Pedido = { id: number; numero: number; tipo: string; nome: string; mesa: string | null; total_centavos: number; criado_em: string; pagamentos: Parte[]; pago?: boolean };
type Linha = Record<string, unknown> & { id: number };
export const ABERTO: Linha = { id: 7, aberto_em: '2026-12-28T11:02:00Z', aberto_por: 'Ana Souza', fundo_centavos: 10_000 };
export const pedido = (id: number, numero: number, total_centavos: number, minutos: number, quem = {}): Pedido => ({ id, numero, tipo: 'balcao', nome: '', mesa: null, total_centavos, criado_em: ha(minutos), pagamentos: [], ...quem });
/** The day of the example: 100,00 at the start, plus 250,00 in cash and 30,00 put in, less 80,00 taken out and 20,00 given back. */
export const ESPERADO = 28_000;
export const contar = (contado_centavos: number, caixa: Linha = ABERTO): Linha => ({
  ...caixa, fechado_em: AGORA.toISOString(), fechado_por: 'Davi Reis', contado_centavos, esperado_centavos: ESPERADO, diferenca_centavos: contado_centavos - ESPERADO,
  dinheiro_centavos: 25_000, pix_centavos: 123_450, debito_centavos: 4100, credito_centavos: 5200, sangrias_centavos: 8000, suprimentos_centavos: 3000, pedidos_a_receber: 3,
  devolvido_dinheiro_centavos: 2000, devolvido_pix_centavos: 0, devolvido_debito_centavos: 0, devolvido_credito_centavos: 0,
});

/** The API of the register with a memory of its own, which recognizes what it already has, like the real one. `desvios` changes the next answers: a refusal, a lost connection (null) or something that enters and whose answer is lost. */
type Desvio = Resposta | Promise<Resposta | undefined> | 'entrou e caiu' | undefined;
type Loja = { caixa: Linha | null; pedidos: Pedido[]; fechados: Linha[]; movimentos: Map<unknown, string>; enviados: [string, unknown][]; desvios: Record<string, Desvio> };
function responder(loja: Loja, caminho: string, corpo: Record<string, unknown>): Resposta {
  const [, id] = /^pedidos\/(\d+)\/pagamento$/.exec(caminho) ?? [];
  if (caminho === 'caixa') return { json: loja.caixa };
  if (caminho === 'caixas') return { json: loja.fechados };
  if (caminho === 'pedidos/a-receber') return { json: loja.pedidos.filter(({ pago }) => !pago) };
  if (caminho === 'caixa/abrir') return loja.caixa ? recusa(409, 'O caixa já está aberto, e nada mudou.') : { status: 201, json: (loja.caixa = { ...ABERTO, id: 8, aberto_por: 'Davi Reis', ...corpo }) };
  if (caminho === 'caixa/movimentos') {
    const antes = loja.movimentos.get(corpo.identificador);
    if (antes && antes !== JSON.stringify(corpo)) return recusa(409, 'Esse identificador já é de outra sangria ou suprimento.');
    loja.movimentos.set(corpo.identificador, JSON.stringify(corpo));
    return { json: corpo };
  }
  if (caminho === 'caixa/fechar') {
    const fechado = loja.fechados.find((cada) => cada.id === corpo.caixa_id) ?? contar(corpo.contado_centavos as number, loja.caixa!);
    if (fechado.contado_centavos !== corpo.contado_centavos) return recusa(409, 'Este caixa já foi fechado com outro valor contado, e nada mudou.');
    if (fechado.id === loja.caixa?.id) Object.assign(loja, { caixa: null, fechados: [fechado, ...loja.fechados] });
    return { json: fechado };
  }
  const qual = loja.pedidos.find((cada) => cada.id === Number(id))!;
  const partes = corpo.partes as Parte[];
  if (qual.pago && JSON.stringify(qual.pagamentos) !== JSON.stringify(partes)) return recusa(409, 'Este pedido já foi pago de outra forma, e nada mudou.');
  if (!qual.pago && !loja.caixa) return recusa(409, 'O caixa está fechado, e o pagamento não foi gravado.');
  Object.assign(qual, { pago: true, pagamentos: partes });
  return { json: { ...qual, pagamentos: partes.map((parte) => ({ ...parte, troco_centavos: parte.recebido_centavos ? parte.recebido_centavos - parte.valor_centavos : null })) } };
}

export const test = base.extend<{ loja: Loja }>({
  hasTouch: true,
  loja: async ({ context, page }, usar) => {
    const pedidos = [pedido(90, 9, 2350, 4400, { tipo: 'retirada' }), pedido(470, 47, 123_450, 125, { tipo: 'entrega', nome: 'Maria Lima' }), pedido(480, 48, 5100, 8, { nome: 'João', mesa: '4' })];
    const loja: Loja = { caixa: ABERTO, pedidos, fechados: [contar(27_500, { ...ABERTO, id: 6 }), contar(28_200, { ...ABERTO, id: 5 }), contar(ESPERADO, { ...ABERTO, id: 4 })], movimentos: new Map(), enviados: [], desvios: {} };
    await page.clock.setFixedTime(AGORA);
    await context.route(/\/api\/(caixas?|caixa\/\w+|pedidos\/a-receber|pedidos\/\d+\/pagamento)$/, async (rota) => {
      const [caminho, corpo] = [new URL(rota.request().url()).pathname.slice('/api/'.length), rota.request().postDataJSON() as Record<string, unknown>];
      if (corpo) loja.enviados.push([caminho, corpo]);
      const desvio = loja.desvios[caminho];
      const resposta = desvio === 'entrou e caiu' ? undefined : await desvio;
      const certa = resposta === undefined ? responder(loja, caminho, corpo) : resposta;
      return certa && desvio !== 'entrou e caiu' ? rota.fulfill(certa) : rota.abort();
    });
    await usar(loja);
  },
});

/** Holds an answer until the test lets it go, as it would be. */
export const segurar = (loja: Loja, caminho: string) => {
  let soltar = () => {};
  loja.desvios[caminho] = new Promise((resolve) => { soltar = () => resolve(undefined); });
  return () => { loja.desvios = {}; soltar(); };
};
export const abrir = async (page: Page, quem = ATENDENTE) => {
  await abrirComSessao(page, '/caixa', quem);
  await expect(page.getByText('Carregando…')).toHaveCount(0);
};
export const abrirComoDono = (page: Page) => abrir(page, DONO);
export const janela = (page: Page) => page.getByRole('dialog');
export const botao = (onde: Page | Locator, nome: string | RegExp) => onde.getByRole('button', { name: nome, exact: true });
/** Touches one button of the open window after the other. */
export const tocar = async (page: Page, ...nomes: string[]) => {
  for (const nome of nomes) await botao(janela(page), nome).tap();
};
/** Presses the keys that have a name and types everything else. */
export const teclar = async (page: Page, ...passos: string[]) => {
  for (const passo of passos) await (/^(Tab|Enter|Escape|Backspace)$/.test(passo) ? page.keyboard.press(passo) : page.keyboard.type(passo));
};
/** The value under a label, such as "Troco". */
export const valor = (page: Page, rotulo: string) => janela(page).getByText(rotulo, { exact: true }).locator('..').locator('p').last();
export const deuCerto = (page: Page, frase: string) => expect(page.getByRole('status').filter({ hasText: 'Deu certo.' })).toHaveText(`Deu certo. ${frase}`);
export const naoSabe = (page: Page, frase: string) => expect(janela(page).getByRole('status').filter({ hasText: 'Atenção.' })).toHaveText(semSaber(frase));
export const linhas = (page: Page) => page.getByRole('list', { name: 'Pedidos a receber' }).getByRole('listitem');
/** The rules of the design, which buttons are full green in this place, and nothing wider than the screen or taller than it, so no money and no button hides behind a scroll. */
export const conferirTela = async (page: Page, onde: Locator, verde: string[]) => {
  await conferirRegrasDoDesign(page);
  await expect(onde.locator('.bg-primary:visible')).toHaveText(verde);
  const sobra = () => [document.documentElement, ...document.querySelectorAll('dialog[open]')].flatMap((el) => [el.scrollWidth - el.clientWidth, el.matches('dialog') ? el.scrollHeight - el.clientHeight : 0]);
  expect((await page.evaluate(sobra)).filter((pixels) => pixels > 0), 'nada fica para fora').toEqual([]);
};
