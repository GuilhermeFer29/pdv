import { expect, test, type Locator } from '@playwright/test';
import { botao, janela } from '../telas/cadastro';

/** The keyboard walks with Tab, and with the arrows among the options, until it gets there. What it cannot reach stops the day. */
async function chegar(alvo: Locator) {
  await expect(alvo).toBeVisible();
  for (let passo = 0; passo < 80; passo += 1) {
    const tecla = await alvo.evaluate((el) => { const foco = document.activeElement; return foco === el ? '' : foco instanceof HTMLInputElement && foco.type === 'radio' && foco.name === (el as HTMLInputElement).name ? 'ArrowRight' : 'Tab'; });
    if (!tecla) return;
    await alvo.page().keyboard.press(tecla);
  }
  throw new Error(`O teclado não chega a ${alvo}`);
}
/** The two ways of doing everything here: how to go to a place, how to press what is there and how to type a value in the keypad. */
const MODOS = {
  dedo: { ir: (alvo: Locator) => alvo.tap(), apertar: (alvo: Locator) => alvo.tap(), contar: async (teclas: Locator, valor: string) => { for (const algarismo of valor) await botao(teclas, algarismo).tap(); } },
  teclado: {
    ir: chegar, apertar: async (alvo: Locator, tecla = 'Enter') => { await chegar(alvo); await alvo.page().keyboard.press(tecla); },
    contar: async (teclas: Locator, valor: string) => { await chegar(teclas); await teclas.page().keyboard.type(valor); },
  },
};

for (const [quem, { ir, apertar, contar }] of Object.entries(MODOS)) {
  test(`um dia inteiro só com o ${quem}, contra a API de verdade`, async ({ page }) => {
    const onde = async () => ((await janela(page).count()) ? janela(page) : page);
    const tocar = async (...nomes: (string | RegExp)[]) => { for (const nome of nomes) await apertar(botao(await onde(), nome).first()); };
    const escolher = async (nome: string) => apertar((await onde()).getByRole('radio', { name: nome, exact: true }), 'Space');
    const escrever = async (campo: string, texto: string) => { await ir(page.getByLabel(campo, { exact: true })); await page.keyboard.type(texto); };
    const digitar = (valor: string) => contar(janela(page).getByRole('group', { name: 'Teclado numérico' }), valor);
    const abrir = async (tela: string) => { await apertar(page.getByRole('link', { name: tela, exact: true })); await expect(page.getByRole('heading', { level: 1 })).toHaveText(tela); };
    const ler = (frase: string) => expect(page.getByText(frase)).toBeVisible();

    await page.goto('/');
    await escrever('E-mail', `${quem}-${process.env.PDV_RODADA}@loja.example`);
    await escrever('Senha', 'segredo-do-davi');
    await tocar('Entrar');
    await abrir('Produtos');
    await tocar('Nova categoria');
    await escrever('Nome', 'Lanches');
    await escolher('Não');
    await tocar('Salvar categoria');
    await ler('Categoria Lanches criada.');
    await tocar('Novo produto');
    await escrever('Nome', 'X-bacon');
    await escolher('Lanches');
    await escrever('Preço (R$)', '22,00');
    await tocar('Salvar produto');
    await ler('X-bacon cadastrado.');

    await abrir('Caixa');
    await tocar('Abrir caixa');
    await digitar('5000');
    await tocar('Abrir caixa com R$ 50,00');
    await ler('Caixa aberto por Davi Reis, com R$ 50,00 na gaveta.');

    await abrir('Venda');
    await escolher('Lanches');
    await tocar(/^X-bacon/, 'Receber R$ 22,00', 'Dinheiro com troco');
    await digitar('5000');
    await tocar('Concluir');
    await ler('Pedido 1 pago em dinheiro e enviado para a cozinha. Troco de R$ 28,00.');
    await escolher('Lanches');
    await tocar(/^X-bacon/, 'Receber R$ 22,00', 'Pix');
    await ler('Pedido 2 pago em Pix e enviado para a cozinha.');

    await abrir('Cozinha');
    await expect(page.getByRole('article')).toHaveText([/1.*X-bacon/, /2.*X-bacon/]);
    await page.waitForTimeout(700); // a card that has just arrived takes no touch
    await tocar('Pronto');
    await expect(botao(page.getByRole('article').first(), 'Desfazer')).toBeVisible();

    await abrir('Fila');
    await tocar(/^Pedido 1 /, 'Entregue');
    await ler('Pedido 1 entregue.');
    await tocar(/^Pedido 2 /, 'Cancelar pedido 2');
    await escrever('Motivo do cancelamento', 'Cliente desistiu');
    await escolher('Não foi feito');
    await tocar('Cancelar pedido 2');
    await ler('Pedido 2 cancelado. O que ele tirou do estoque voltou. Devolva ao cliente R$ 22,00 em Pix.');
    await tocar('Fechar');

    await abrir('Caixa');
    await tocar('Fechar caixa');
    await digitar('7200');
    await tocar('Continuar com R$ 72,00', 'Fechar caixa com R$ 72,00');
    await expect(janela(page)).toContainText('Bateu');
    await tocar('Fechar');

    await abrir('Relatórios');
    await expect(page.locator('dl > div')).toHaveText(['VendidoR$ 22,00', /^Taxas/, 'Pedidos1', /^Valor médio/, 'Falta receberR$ 0,00', 'CanceladoR$ 22,00']);
    await expect(page.getByRole('table', { name: 'Como pagaram' }).locator('tbody tr').last()).toHaveText('TotalR$ 44,00R$ 22,00R$ 22,00');
  });
}
