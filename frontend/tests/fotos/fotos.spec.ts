import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { botao, janela } from '../telas/cadastro';

const [PASTA, PESO] = ['../docs/fotos', 250_000]; // the same limit as backend/tests/test_readme.py
const [TRINTA_DIAS, UM_DIA] = [30, 86_400_000];
const escreverDia = (atras: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(Date.now() - atras * UM_DIA);

/** Saves what is on the screen, once it has all arrived, without the mark of where the finger was. The browser itself writes the webp, without loss (1) if it fits. */
async function fotografar(page: Page, nome: string) {
  mkdirSync(PASTA, { recursive: true });
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('Carregando…')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready.then(() => (document.activeElement as HTMLElement).blur()));
  const png = await page.screenshot({ animations: 'disabled' });
  for (const qualidade of [1, 0.95, 0.9, 0.8]) {
    const webp = Buffer.from(await page.evaluate(async ([base64, quanto]) => {
      const imagem = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
      const tela = new OffscreenCanvas(imagem.width, imagem.height);
      tela.getContext('2d')!.drawImage(imagem, 0, 0);
      return [...new Uint8Array(await (await tela.convertToBlob({ type: 'image/webp', quality: quanto })).arrayBuffer())];
    }, [png.toString('base64'), qualidade] as const));
    if (webp.length <= PESO) return writeFileSync(`${PASTA}/${nome}.webp`, webp);
  }
  throw new Error(`A foto ${nome} não cabe em ${PESO} bytes`);
}

const entrar = async (page: Page, perfil: string) => {
  await page.goto('/');
  await botao(page, `Ver como ${perfil}`).click();
  await expect(page.getByRole('note')).toBeVisible();
};
const abrir = async (page: Page, tela: string) => {
  await page.getByRole('link', { name: tela, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(tela);
};
const pedir = (page: Page, produto: string) => page.getByRole('group', { name: 'Produtos' }).getByRole('button', { name: new RegExp(`^${produto}`) }).click();
/** An order with something added, something taken out and a drink: what a real one has. */
const montar = async (page: Page) => {
  const celular = page.viewportSize()!.width < 1024; // there, the products and the order are two screens
  await pedir(page, 'X-bacon');
  if (celular) await botao(page, /^Ver pedido/).click();
  await page.getByRole('list', { name: 'Itens do pedido' }).getByRole('button', { name: /X-bacon/ }).click();
  for (const nome of [/^sem cebola/, /^Queijo extra/]) await botao(janela(page), nome).click();
  await botao(janela(page), 'Voltar ao pedido').click();
  if (celular) await botao(page, 'Voltar aos produtos').click();
  for (const produto of ['X-tudo', 'Batata frita', 'Refrigerante lata', 'Refrigerante lata']) await pedir(page, produto);
};

test('a venda, o pagamento com troco e o cupom do mesmo pedido', async ({ page }) => {
  await entrar(page, 'dono');
  await montar(page);
  await page.getByLabel('Nome (opcional)').fill('Lívia');
  await page.getByLabel('Mesa (opcional)').fill('4');
  await fotografar(page, 'venda');
  await botao(page, /^Receber R\$/).click();
  await botao(janela(page), 'Dinheiro com troco').click();
  await botao(janela(page), /^R\$ 100,00/).click();
  await fotografar(page, 'pagamento');
  await botao(janela(page), 'Concluir').click();
  await botao(page, 'Ver cupom').click();
  await fotografar(page, 'cupom');
});

test('a fila', async ({ page }) => {
  await entrar(page, 'dono');
  await abrir(page, 'Fila');
  await fotografar(page, 'fila');
});

// A bigger window of the same shape, for the lists to fit: the picture has the same 2880 × 1800 dots.
test.describe('as telas compridas do dono', () => {
  test.use({ viewport: { width: 1632, height: 1020 }, deviceScaleFactor: 2880 / 1632 });
  test('caixa, estoque, produtos e relatório', async ({ page }) => {
    await entrar(page, 'dono');
    await abrir(page, 'Estoque');
    await fotografar(page, 'estoque');
    await abrir(page, 'Produtos');
    await fotografar(page, 'produtos');
    await abrir(page, 'Caixa');
    await page.getByRole('table').locator('tbody tr').first().click(); // the last day that was closed
    await fotografar(page, 'caixa');
    await page.goto(`/relatorios?de=${escreverDia(TRINTA_DIAS - 1)}&ate=${escreverDia(0)}`);
    await expect(page.getByRole('heading', { name: 'Como pagaram' })).toBeVisible();
    // The numbers, and not the fields of the period: from the line that says the dates on.
    await page.getByRole('status').filter({ hasText: /^De / }).evaluate((datas) => { datas.style.scrollMarginTop = '16px'; datas.scrollIntoView(); });
    await fotografar(page, 'relatorios');
  });
});

test('a cozinha, como quem só cozinha a vê', async ({ page }) => {
  await entrar(page, 'cozinha');
  await expect(page.getByRole('article').first()).toBeVisible();
  await fotografar(page, 'cozinha');
});

test.describe('no celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('a venda', async ({ page }) => {
    await entrar(page, 'atendente');
    await montar(page);
    await botao(page, /^Ver pedido/).click();
    await fotografar(page, 'venda-celular');
  });
});
