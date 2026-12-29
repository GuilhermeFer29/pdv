import { expect, type Locator, type Page } from '@playwright/test';
import { abrirPronta, botao, conferirTela, deuCerto, janela, SEM_CONEXAO, teclar } from './cadastro';
import { aviso, recusa, SESSAO, test as base, type Resposta } from './simulacao';

export const AGORA = new Date('2026-12-28T22:30:00Z'); // half past seven in the evening in Brasília
export const ABERTO = { id: 7, aberto_em: '2026-12-28T11:02:00Z', aberto_por: 'Ana Souza', fundo_centavos: 10_000 };
export const VAZIA = 'Nenhum pedido a receber. O que ficar para pagar depois aparece aqui.';
export const pedido = (id: number, numero: number, total_centavos: number, minutos: number, quem = {}) => ({ id, numero, tipo: 'balcao', nome: '', mesa: null, total_centavos, criado_em: new Date(AGORA.getTime() - minutos * 60_000).toISOString(), pago: false, ...quem });
/** The day of the example: 100,00 at the start, plus 250,00 in cash and 30,00 put in, less 80,00 taken out and 20,00 given back. */
export const contar = (contado_centavos: number, caixa = ABERTO) => ({
  ...caixa, fechado_em: AGORA.toISOString(), fechado_por: 'Davi Reis', contado_centavos, esperado_centavos: 28_000, diferenca_centavos: contado_centavos - 28_000, pedidos_a_receber: 3, sangrias_centavos: 8000, suprimentos_centavos: 3000,
  dinheiro_centavos: 25_000, pix_centavos: 123_450, debito_centavos: 4100, credito_centavos: 5200, devolvido_dinheiro_centavos: 2000, devolvido_pix_centavos: 0, devolvido_debito_centavos: 0, devolvido_credito_centavos: 0,
});

/** The API of the register, with a memory of its own. `desvios` changes the next answers: a refusal, a lost connection (null) or something that enters and whose answer is lost. */
type Loja = { caixa: typeof ABERTO | null; pedidos: ReturnType<typeof pedido>[]; fechados: ReturnType<typeof contar>[]; enviados: [string, unknown][]; desvios: Record<string, Resposta | Promise<Resposta | undefined> | 'gravou e caiu' | undefined> };
function responder(loja: Loja, caminho: string, corpo: { fundo_centavos: number; contado_centavos: number; partes: { forma: string; valor_centavos: number; recebido_centavos?: number }[] }): Resposta {
  if (caminho === 'caixa') return { json: loja.caixa };
  if (caminho === 'caixas') return { json: loja.fechados };
  if (caminho === 'pedidos/a-receber') return { json: loja.pedidos.filter(({ pago }) => !pago) };
  if (caminho === 'caixa/movimentos') return { json: corpo };
  if (caminho === 'caixa/abrir') return loja.caixa ? recusa(409, 'O caixa já está aberto, e nada mudou.') : { json: (loja.caixa = { ...ABERTO, id: 8, aberto_por: 'Davi Reis', fundo_centavos: corpo.fundo_centavos }) };
  if (caminho === 'caixa/fechar') return Object.assign(loja, { caixa: null }), { json: contar(corpo.contado_centavos) };
  const qual = loja.pedidos.find(({ id }) => caminho === `pedidos/${id}/pagamento`)!;
  if (!qual.pago && !loja.caixa) return recusa(409, 'O caixa está fechado, e o pagamento não foi gravado.');
  return { json: { ...Object.assign(qual, { pago: true }), pagamentos: corpo.partes.map(({ forma, valor_centavos, recebido_centavos = valor_centavos }) => ({ forma, troco_centavos: recebido_centavos - valor_centavos })) } };
}

export const test = base.extend<{ loja: Loja }>({
  hasTouch: true,
  loja: async ({ context, page }, usar) => {
    const pedidos = [pedido(90, 9, 2350, 4400, { tipo: 'retirada' }), pedido(470, 47, 123_450, 125, { tipo: 'entrega', nome: 'Maria Lima' }), pedido(480, 48, 5100, 8, { nome: 'João', mesa: '4' })];
    const loja: Loja = { caixa: ABERTO, pedidos, fechados: [27_500, 28_200, 28_000].map((contado, i) => contar(contado, { ...ABERTO, id: 6 - i })), enviados: [], desvios: {} };
    await page.clock.setFixedTime(AGORA);
    await context.route(/\/api\/(caixas?|caixa\/\w+|pedidos\/a-receber|pedidos\/\d+\/pagamento)$/, async (rota) => {
      const [caminho, corpo] = [new URL(rota.request().url()).pathname.slice('/api/'.length), rota.request().postDataJSON()];
      if (corpo) loja.enviados.push([caminho, corpo]);
      const desvio = await loja.desvios[caminho];
      const resposta = desvio === undefined || desvio === 'gravou e caiu' ? responder(loja, caminho, corpo) : desvio;
      return resposta && desvio !== 'gravou e caiu' ? rota.fulfill(resposta) : rota.abort();
    });
    await usar(loja);
  },
});

export const abrir = (page: Page, quem = { ...SESSAO, perfil: 'atendente' }) => abrirPronta(page, '/caixa', quem);
export const aReceber = (page: Page) => page.getByRole('list', { name: 'Pedidos a receber' }).getByRole('listitem');
type Fim = { certo?: string; errado?: string; duvida?: string; porque?: string; falta?: string; foco?: Locator; valores?: Record<string, string> };
/** What the screen says: the notice, the refusal, the doubt, when the window only offers to send the same again, what is missing in a division, what has the focus, and the values under their labels, such as "Troco". */
export const ler = async (page: Page, { certo, errado, duvida, porque = SEM_CONEXAO, falta, foco, valores = {} }: Fim) => {
  if (certo) await deuCerto(page, certo);
  if (errado) await expect(aviso(page).first()).toHaveText(`Não deu certo. ${errado}`);
  if (duvida) await expect(janela(page).locator('button:visible, [role="status"]:visible:not(:empty)')).toHaveText(['Fechar', `Atenção. ${duvida} ${porque} Nada é lançado duas vezes.`, 'Tentar de novo']);
  if (falta) await expect(janela(page).locator('.t-section')).toHaveText(falta);
  for (const [rotulo, valor] of Object.entries(valores)) await expect(janela(page).getByText(rotulo, { exact: true }).locator('..').locator('p').last()).toHaveText(valor);
  if (foco) await expect(foco).toBeFocused();
};
/** Touches one button after the other, in the window if there is one open, and reads what comes of it. `digitar` does the same with the keyboard. */
export const tocar = async (page: Page, toques: string | readonly string[], fim: Fim = {}) => {
  for (const nome of [toques].flat()) await botao((await janela(page).count()) ? janela(page) : page, nome).tap();
  await ler(page, fim);
};
export const digitar = (page: Page, teclas: readonly string[], fim: Fim = {}) => teclar(page, ...teclas).then(() => ler(page, fim));
/** A finger that touches twice and, a while later, once more at the point where the button was. */
export const insistir = async (page: Page, nome: string) => {
  const { x, y, width, height } = (await botao((await janela(page).count()) ? janela(page) : page, nome).boundingBox())!;
  for (const espera of [150, 500, 200]) await page.touchscreen.tap(x + width / 2, y + height / 2).then(() => page.waitForTimeout(espera));
};
/** After each group of touches the window keeps the rules of the design, has these green buttons and fits in the screen: no money and no button hides behind a scroll. */
export const conferirPassos = async (page: Page, ...passos: [toques: string | string[], ...verde: string[]][]) => {
  for (const [toques, ...verde] of passos) {
    await tocar(page, toques);
    await expect(janela(page).getByText('Enviando…')).toHaveCount(0);
    await conferirTela(page, janela(page), verde);
    expect(await janela(page).evaluate((el) => el.scrollHeight - el.clientHeight), 'cabe sem rolar').toBe(0);
  }
};
