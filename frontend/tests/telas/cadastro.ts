import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { conferirRegrasDoDesign } from './regras';
import { abrirComSessao, aviso, type Resposta, type SESSAO } from './simulacao';

export const SEM_CONEXAO = 'Não foi possível falar com o sistema. Confira a internet e tente de novo.';
export const PERGUNTA = 'O que você digitou ainda não foi salvo. Quer fechar assim mesmo?';
export type Item = Record<string, unknown> & { id: number };
export type Desvio = Resposta | Promise<Resposta | undefined> | 'gravou e caiu' | undefined;

/** A list of the API with a memory of its own. `ver` answers a search. `desvios` changes the next answers, by method and search, such as "GET ?busca=ana" or only "GET": a refusal, a lost connection (null) or a record that is saved and whose answer is lost. */
export async function simularLista(context: BrowserContext, lista: string, itens: Item[], ver = (todos: Item[], _busca: string) => todos) {
  const cadastro = { itens, enviados: [] as [string, unknown][], buscas: [] as string[], desvios: {} as Record<string, Desvio> };
  await context.route((url) => new RegExp(`^/api/${lista}(/\\d+(/(desativar|reativar|senha))?)?$`).test(url.pathname), async (rota) => {
    const [metodo, url, corpo] = [rota.request().method(), new URL(rota.request().url()), rota.request().postDataJSON() as object | null];
    const [resto, busca] = [url.pathname.slice(`/api/${lista}`.length), url.searchParams.get('busca') ?? ''];
    if (metodo === 'GET') cadastro.buscas.push(busca);
    else cadastro.enviados.push([`${metodo} ${resto}`.trim(), corpo]);
    const desvio = cadastro.desvios[`${metodo} ${url.search}`] ?? cadastro.desvios[metodo];
    const resposta = desvio === 'gravou e caiu' ? undefined : await desvio;
    if (resposta !== undefined) return resposta ? rota.fulfill(resposta) : rota.abort();
    if (metodo === 'GET') return rota.fulfill({ json: ver(cadastro.itens, busca) });
    const antes = cadastro.itens.find(({ id }) => id === parseInt(resto.slice(1), 10));
    const salvo = { ativo: true, ...antes, ...corpo, ...(/ativar$/.test(resto) && { ativo: resto.endsWith('/reativar') }), id: antes?.id ?? 100 + cadastro.enviados.length } as Item;
    cadastro.itens = antes ? cadastro.itens.map((item) => (item === antes ? salvo : item)) : [salvo, ...cadastro.itens];
    return desvio === 'gravou e caiu' ? rota.abort() : rota.fulfill({ json: salvo });
  });
  return cadastro;
}

/** Opens a screen as someone who entered before, and waits for its data. */
export const abrirPronta = (page: Page, caminho: string, quem: typeof SESSAO) => abrirComSessao(page, caminho, quem).then(() => expect(page.getByText('Carregando…')).toHaveCount(0));
/** Holds an answer until the test lets it go: with something in its place, or as it would be. */
export const segurar = (desvios: Record<string, Desvio>, chamada: string) => {
  let soltar = (_?: Resposta) => {};
  desvios[chamada] = new Promise((resolve) => { soltar = resolve; });
  return soltar;
};
export const botao = (onde: Page | Locator, nome: string | RegExp) => onde.getByRole('button', { name: nome, exact: true });
export const janela = (page: Page) => page.getByRole('dialog');
export const campo = (page: Page, nome: string) => janela(page).getByLabel(nome, { exact: true });
export const linhas = (page: Page) => page.getByRole('table').locator('tbody tr');
export const titulo = (page: Page) => page.getByRole('heading', { level: 1 });
export const deuCerto = (page: Page, frase: string) => expect(page.getByRole('status').filter({ hasText: 'Deu certo.' })).toHaveText(`Deu certo. ${frase}`);
export const naoSalvou = (page: Page) => expect(aviso(page).last()).toHaveText(`Não deu certo. Não foi salvo. ${SEM_CONEXAO}`);
/** Touches the save button of the open window and, when it should be saved, reads the notice. */
export const salvar = async (page: Page, frase?: string) => {
  await botao(janela(page), /^Salvar /).tap();
  if (frase) await deuCerto(page, frase);
};
export const salvarSemConexao = (page: Page) => salvar(page).then(() => naoSalvou(page));
export const fecharSemSalvar = async (page: Page) => {
  for (const nome of ['Fechar', 'Fechar sem salvar']) await botao(janela(page), nome).click();
};
/** Presses the keys that have a name and types everything else. */
export const teclar = async (page: Page, ...passos: string[]) => {
  for (const passo of passos) await (/^(Tab|Enter|Escape|F\d|Arrow\w+)$/.test(passo) ? page.keyboard.press(passo) : page.keyboard.type(passo));
};
/** Each wrong value has its sentence below the field, which takes the focus. With the right one, the sentence goes away. */
export const conferirErros = async (page: Page, casos: readonly (readonly [alvo: Locator, frase: string, errados: readonly string[], certo: string])[]) => {
  for (const [alvo, frase, errados, certo] of casos) {
    for (const errado of errados) {
      await alvo.fill(errado);
      await salvar(page);
      await expect(alvo, errado).toHaveAccessibleDescription(frase);
      await expect(alvo, errado).toBeFocused();
    }
    await alvo.fill(certo);
    await expect(alvo).toHaveAccessibleDescription('');
  }
};
/** The rules of the design, which buttons are full green in this place, and nothing wider than the screen or than the window. */
export const conferirTela = async (page: Page, onde: Locator, verde: string[]) => {
  await conferirRegrasDoDesign(page);
  await expect(onde.locator('.bg-primary:visible')).toHaveText(verde);
  expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('dialog[open]')].map((el) => el.scrollWidth - el.clientWidth).filter((sobra) => sobra > 0)), 'nada passa da largura').toEqual([]);
};
