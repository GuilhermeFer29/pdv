import { expect, type Locator, type Page } from '@playwright/test';
import { ABERTO, AGORA, ler } from './caixa';
import { abrirPronta, botao, janela, type Desvio } from './cadastro';
import { recusa, SESSAO, test as base, type Resposta } from './simulacao';

export const ATENDENTE = { ...SESSAO, perfil: 'atendente' };
export const SENHA_DO_DONO = 'Segredo-do-Davi';
export const FRASES = {
  cancelado: 'Este pedido foi cancelado, e nada mudou', jaCancelado: 'Este pedido já foi cancelado, e nada mudou: o dinheiro e o estoque voltam uma vez só', outraForma: 'Este pedido já foi pago de outra forma, e nada mudou. Se a forma está errada, corrija o pagamento',
  semSenha: 'Este pedido já foi pago, e não foi cancelado. Peça a senha do dono para cancelar e devolver o dinheiro', senhaErrada: 'O pedido não foi cancelado: a senha não confere com a de um dono desta loja.', doisDonos: 'O pedido não foi cancelado: esta loja tem mais de um dono. Envie também o e-mail do dono que digitou a senha',
  espera: 'Muitas tentativas. Tente de novo em 12 minutos.', semCaixa: 'O caixa está fechado, e o pedido não foi cancelado: o dinheiro do cliente sai do caixa aberto. Abra o caixa e cancele de novo', semDinheiro: 'O pedido não foi cancelado: não há na gaveta o dinheiro para devolver ao cliente. Lance um suprimento e cancele de novo', outroCaixa: 'O caixa em que este pedido entrou já fechou, e o pagamento continua como estava. Avise o dono da diferença',
};

type Parte = { forma: string; valor_centavos: number; recebido_centavos?: number | null };
const pagar = (partes: Parte[]) => partes.map(({ recebido_centavos = null, ...parte }) => ({ ...parte, recebido_centavos, troco_centavos: recebido_centavos && recebido_centavos - parte.valor_centavos }));
export const PAGO = { pagamento: 'pago', pagamentos: pagar([{ forma: 'pix', valor_centavos: 5100 }]) };
export const DIVIDIDO = { pagamento: 'pago', pagamentos: pagar([{ forma: 'pix', valor_centavos: 3100 }, { forma: 'dinheiro', valor_centavos: 2000, recebido_centavos: 5000 }]) };
export const CANCELADO = { preparo: 'cancelado', cancelamento: { motivo: 'Cliente desistiu', lanche_feito: false, cancelado_por: 'Bia Lima', autorizado_por: 'Davi Reis' as string | null, cancelado_em: AGORA.toISOString() } };
/** Order 48 has the id 480, so a test sees when one takes the place of the other. */
export const pedido = (numero: number, minutos: number, resto = {}) => ({
  id: numero * 10, numero, minutos, atrasado: minutos >= 15, tipo: 'balcao', nome: '', mesa: null, telefone: null, endereco: null, preparo: 'na_fila', pagamento: 'a_receber', taxa_de_entrega_centavos: 0, total_centavos: 5100,
  criado_em: new Date(AGORA.getTime() - minutos * 60_000).toISOString(), registrado_por: 'Ana Souza', itens: [{ nome: 'X-bacon', unidades: 2, total_centavos: 5100, remocoes: [] as string[], adicionais: [] as object[], observacao: '' }], pagamentos: [] as ReturnType<typeof pagar>, cancelamento: null as typeof CANCELADO.cancelamento | null, ...resto,
});
export const ENTREGA = {
  tipo: 'entrega', nome: 'Maria Lima', telefone: '43999990000', endereco: { logradouro: 'Rua das Flores', numero: '10', bairro: 'Centro', complemento: 'Apto 31', referencia: 'Portão azul' }, taxa_de_entrega_centavos: 600,
  itens: [{ nome: 'X-bacon', unidades: 1, total_centavos: 2700, remocoes: ['sem cebola', 'sem tomate'], adicionais: [{ nome: 'Bacon extra', preco_centavos: 500 }], observacao: 'bem passado' }, { nome: 'Refrigerante lata', unidades: 2, total_centavos: 1800, remocoes: [], adicionais: [], observacao: '' }],
};

/** The API of the orders, with a memory of its own. `desvios` changes the next answers, by what was called: a refusal, a lost connection (null) or something that enters and whose answer is lost. `lidos` counts the reads. */
type Pedido = ReturnType<typeof pedido>;
export type Loja = { caixa: typeof ABERTO | null; donos: string[]; pedidos: Pedido[]; lidos: string[]; enviados: [string, unknown][]; desvios: Record<string, Desvio> };
type Corpo = { partes: Parte[]; motivo: string; lanche_feito: boolean; senha_do_dono?: string; email_do_dono?: string };
const inteiro = ({ minutos, atrasado, ...resto }: Pedido): Resposta => ({ json: resto }); // the queue says how long it waits, the order says when it came
function mudar(loja: Loja, qual: Pedido, acao: string, corpo: Corpo, dono: boolean): Resposta {
  const pago = qual.pagamento === 'pago';
  if (acao.endsWith('cancelar')) {
    if (qual.preparo === 'cancelado') return recusa(409, FRASES.jaCancelado);
    if (pago && !dono && !corpo.senha_do_dono) return recusa(403, FRASES.semSenha);
    if (pago && !dono && loja.donos.length > 1 && !corpo.email_do_dono) return recusa(403, FRASES.doisDonos);
    if (pago && !dono && corpo.senha_do_dono !== SENHA_DO_DONO) return recusa(403, FRASES.senhaErrada);
    if (pago && !loja.caixa) return recusa(409, FRASES.semCaixa);
    Object.assign(qual, { preparo: 'cancelado', cancelamento: { ...CANCELADO.cancelamento, motivo: corpo.motivo, lanche_feito: corpo.lanche_feito, cancelado_por: dono ? 'Davi Reis' : 'Ana Souza', autorizado_por: pago && !dono ? 'Davi Reis' : null } });
  } else if (qual.preparo === 'cancelado') return recusa(409, FRASES.cancelado);
  else if (acao.endsWith('pagamento')) {
    if (!loja.caixa) return recusa(409, acao.startsWith('PUT') ? FRASES.outroCaixa : 'O caixa está fechado, e o pagamento não foi gravado. Abra o caixa e receba de novo');
    if (pago && acao.startsWith('POST')) return recusa(409, FRASES.outraForma);
    Object.assign(qual, { pagamento: 'pago', pagamentos: pagar(corpo.partes) });
  } else {
    Object.assign(qual, { preparo: acao.split(' ')[1] });
    return { json: { id: qual.id, numero: qual.numero, preparo: qual.preparo } };
  }
  return inteiro(qual);
}
function responder(loja: Loja, caminho: string, metodo: string, corpo: Corpo, dono: boolean): Resposta {
  if (caminho === 'caixa') return { json: loja.caixa };
  if (caminho === 'caixa/abrir') return { json: (loja.caixa = ABERTO) };
  if (caminho === 'pedidos') return { json: loja.pedidos.map((cada) => inteiro(cada)!.json) };
  if (caminho === 'fila') return { json: loja.pedidos.filter(({ preparo }) => ['na_fila', 'pronto'].includes(preparo)).sort((um, outro) => Number(outro.preparo === 'pronto') - Number(um.preparo === 'pronto') || outro.minutos - um.minutos).map(({ criado_em, pagamentos, cancelamento, registrado_por, ...daFila }) => daFila) };
  const [, id, acao] = caminho.split('/');
  const qual = loja.pedidos.find((cada) => cada.id === Number(id));
  if (!qual) return recusa(404, 'Pedido não encontrado');
  return acao ? mudar(loja, qual, `${metodo} ${acao}`, corpo, dono) : inteiro(qual);
}

export const test = base.extend<{ loja: Loja }>({
  hasTouch: true,
  loja: async ({ context, page }, usar) => {
    const pedidos = [pedido(48, 8, { nome: 'João', mesa: '4' }), pedido(45, 11, { preparo: 'pronto', ...PAGO }), pedido(42, 19, { ...ENTREGA }), pedido(47, 3, { tipo: 'retirada', nome: 'Caio', ...DIVIDIDO })];
    const loja: Loja = { caixa: ABERTO, donos: ['davi@lanchonete.com.br'], pedidos, lidos: [], enviados: [], desvios: {} };
    // The clock stands still: only the test makes the three seconds pass.
    await page.clock.install({ time: AGORA.getTime() - 60_000 });
    await page.clock.pauseAt(AGORA);
    await context.route(/\/api\/(fila|caixa(\/abrir)?|pedidos(\/\d+(\/[\w-]+)?)?)(\?.*)?$/, async (rota) => {
      const [url, metodo, corpo] = [new URL(rota.request().url()), rota.request().method(), rota.request().postDataJSON()];
      const caminho = url.pathname.slice('/api/'.length);
      if (metodo === 'GET') loja.lidos.push(caminho + url.search);
      else loja.enviados.push([`${metodo} ${caminho}`, corpo]);
      const desvio = loja.desvios[`${metodo} ${caminho}`];
      const resposta = desvio === 'gravou e caiu' ? undefined : await desvio;
      const certa = resposta === undefined ? responder(loja, caminho, metodo, corpo, (await rota.request().headerValue('Authorization'))!.includes('dono')) : resposta;
      return certa && desvio !== 'gravou e caiu' ? rota.fulfill(certa) : rota.abort();
    });
    await usar(loja);
  },
});

export const abrir = (page: Page, caminho = '/fila', perfil = 'atendente') => abrirPronta(page, caminho, { ...ATENDENTE, perfil, token: `cabeca.${perfil}.assinatura` });
export const assentar = (page: Page) => page.evaluate(async () => { for (let vez = 0; vez < 4; vez += 1) await fetch('/api/eu').catch(() => {}); }); // whatever was already answered has arrived, with what the screen asks because of it
export const irPara = (page: Page, endereco: string) => page.evaluate((novo) => { history.pushState({}, '', novo); dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, endereco); // inside the site, as with the back button
/** Waits for what a finger is going to touch and for the instants in which a window that has just changed takes no touch, which only pass by the clock of the test. */
export const firmar = (page: Page, alvo: Locator) => expect(alvo).toBeVisible().then(() => page.clock.runFor(300)).then(() => alvo);
export const tocar = async (page: Page, toques: string | readonly string[], fim: Parameters<typeof ler>[1] = {}) => {
  for (const nome of [toques].flat()) await (await firmar(page, botao((await janela(page).count()) ? janela(page) : page, nome))).tap();
  await ler(page, fim);
};
