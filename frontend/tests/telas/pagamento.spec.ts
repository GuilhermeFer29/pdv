import { expect, type Page } from '@playwright/test';
import { abrir, aReceber, conferirPassos, mostra, naoDeu, naoSabe, PAGO_DE_OUTRA_FORMA, pedido, test, tocar, VAZIA } from './caixa';
import { botao, deuCerto, janela, segurar, teclar, titulo } from './cadastro';
import { aviso, FORA_DO_AR, recusa } from './simulacao';

const [RECEBER, OUTRO] = ['Receber pedido 48', 'Receber pedido 47']; // of R$ 51,00 and R$ 1.234,50
const SEM_RESPOSTA = 'Não sabemos se o pagamento entrou.';
const PAGAMENTO = 'pedidos/480/pagamento';
const enviou = (forma: string, recebido_centavos?: number) => [PAGAMENTO, { partes: [{ forma, valor_centavos: 5100, ...(recebido_centavos && { recebido_centavos }) }] }];
const falta = (page: Page) => janela(page).locator('.t-section');
const partes = (page: Page) => janela(page).getByRole('list', { name: 'Partes' }).getByRole('listitem');

test.beforeEach(({ page, loja: _ }) => abrir(page));

for (const width of [1366, 1024]) {
  test(`em ${width} px, cada passo do pagamento cumpre as regras do design e cabe na tela, e o verde só aparece em concluir`, async ({ page, loja }) => {
    const com64 = async (...nomes: string[]) => { for (const nome of nomes) await expect(botao(janela(page), nome)).toHaveCSS('height', '64px'); };
    await page.setViewportSize({ width, height: 768 });
    await conferirPassos(page, [[RECEBER]]);
    await expect(janela(page).getByRole('heading')).toHaveText(RECEBER);
    await com64('Dinheiro exato', 'Pix', 'Débito', 'Crédito', 'Dinheiro com troco', 'Dividir');
    await conferirPassos(page, [['Dinheiro com troco', 'R$ 60,00'], 'Concluir']);
    if (width === 1366) await page.screenshot({ path: '../docs/telas/pagamento.png', animations: 'disabled' });
    await conferirPassos(page, [['9', '9', '9', '9', '9', 'Concluir'], 'Concluir com R$ 999,99'], [['Corrigir o valor', 'Voltar', 'Dividir', '1', '0', '00', 'Pix', '1', '0', '00', 'Débito']]);
    await com64('Dinheiro', 'Pix', 'Débito', 'Crédito');
    loja.desvios[PAGAMENTO] = null;
    await conferirPassos(page, [['Dinheiro'], 'Concluir'], [['Concluir']]);
    await naoSabe(page, SEM_RESPOSTA);
    Object.assign(loja, { desvios: {}, caixa: null });
    await conferirPassos(page, [['Tentar de novo'], 'Abrir caixa com R$ 0,00']);
  });
}

test('um toque recebe em dinheiro exato, Pix, débito e crédito, e a lista e o aviso dizem que o pedido foi recebido', async ({ page, loja }) => {
  for (const nome of ['Dinheiro exato', 'Pix', 'Débito', 'Crédito']) {
    loja.pedidos = [pedido(470, 47, 900, 9), pedido(480, 48, 5100, 8)];
    await page.reload();
    await tocar(page, RECEBER);
    await mostra(page, { Total: 'R$ 51,00' });
    await tocar(page, nome);
    await deuCerto(page, 'Pedido 48 recebido.');
    await expect(aReceber(page)).toHaveCount(1);
    await expect(titulo(page)).toBeFocused(); // the button that opened the window went away with its order
  }
  expect(loja.enviados).toEqual(['dinheiro', 'pix', 'debito', 'credito'].map((forma) => enviou(forma)));
});

test('dinheiro com troco: os atalhos das notas e o teclado dizem o recebido, a tela mostra o troco, e o aviso repete o que a API calculou', async ({ page, loja }) => {
  await tocar(page, RECEBER, 'Dinheiro com troco');
  await expect(janela(page).getByRole('button', { name: /^R\$/ })).toHaveText(['R$ 55,00', 'R$ 60,00', 'R$ 100,00']);
  await mostra(page, { Recebido: 'R$ 0,00', Falta: 'R$ 51,00' });
  await tocar(page, 'Concluir');
  await naoDeu(page, 'Falta R$ 51,00. Digite quanto o cliente entregou.');
  await tocar(page, 'R$ 100,00');
  await expect(aviso(page)).toHaveCount(0);
  await mostra(page, { Recebido: 'R$ 100,00', Troco: 'R$ 49,00' });
  await expect(janela(page).getByText('R$ 49,00')).toHaveCSS('font-size', '40px');
  await tocar(page, '7', '0', '00'); // a key after a shortcut starts another value
  await mostra(page, { Recebido: 'R$ 70,00', Troco: 'R$ 19,00' });
  loja.desvios[PAGAMENTO] = { json: { numero: 48, pagamentos: [{ troco_centavos: 1890 }] } };
  await tocar(page, 'Concluir');
  await deuCerto(page, 'Pedido 48 recebido. Troco de R$ 18,90.');
  expect(loja.enviados).toEqual([enviou('dinheiro', 7000)]);
});

test('só com o teclado: os números digitam de qualquer lugar da janela, Enter conclui, também com o foco numa tecla ou depois de um atalho, e Esc fecha', async ({ page, loja }) => {
  const abrirTroco = async () => {
    await botao(page, RECEBER).press('Enter');
    await botao(janela(page), 'Dinheiro com troco').press('Enter');
  };
  await abrirTroco();
  await botao(janela(page), 'Fechar').focus();
  await teclar(page, '6000');
  await mostra(page, { Troco: 'R$ 9,00' });
  await teclar(page, 'Escape');
  await expect(janela(page)).toHaveCount(0);
  await expect(botao(page, RECEBER)).toBeFocused();
  for (const [ultimo, troco] of [['0', ''], ['R$ 55,00', ' Troco de R$ 4,00.']] as const) {
    loja.pedidos = [pedido(480, 48, 5100, 8)];
    await page.reload();
    await abrirTroco();
    await teclar(page, 'Enter', '510');
    await botao(janela(page), ultimo).press('Space');
    if (!troco) await botao(janela(page), '7').focus();
    await teclar(page, 'Enter');
    await deuCerto(page, `Pedido 48 recebido.${troco}`);
  }
  expect(loja.enviados).toEqual([enviou('dinheiro', 5100), enviou('dinheiro', 5500)]);
});

test('um recebido maior que 10 vezes o total pergunta antes, e o Enter do leitor de código não responde nem recebe', async ({ page, loja }) => {
  await tocar(page, RECEBER);
  // At the first step a code that is read pays nothing, and an Enter that is held down only opens the next step.
  await teclar(page, '7891000100103', 'Enter');
  await botao(janela(page), 'Dinheiro com troco').focus();
  for (let vez = 0; vez < 3; vez += 1) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(aviso(page)).toHaveCount(0);
  await teclar(page, '51000', 'Enter');
  await deuCerto(page, 'Pedido 48 recebido. Troco de R$ 459,00.');
  await tocar(page, OUTRO, 'Dinheiro com troco');
  await teclar(page, '1234501', 'Enter', 'Enter', '99');
  await expect(janela(page)).toContainText('O cliente entregou R$ 12.345,01 para pagar R$ 1.234,50? Confira antes de concluir.');
  await expect(botao(janela(page), 'Concluir')).toHaveCount(0);
  await tocar(page, 'Corrigir o valor');
  await mostra(page, { Recebido: 'R$ 12.345,01' });
  await tocar(page, 'Concluir');
  await teclar(page, 'Tab', 'Tab');
  await expect(botao(janela(page), 'Concluir com R$ 12.345,01')).toBeFocused();
  expect(loja.enviados).toHaveLength(1);
  await teclar(page, 'Enter');
  await deuCerto(page, 'Pedido 47 recebido. Troco de R$ 11.110,51.');
});

test('dividir: cada parte vira uma linha que se tira, "Falta" fica até zerar, só o dinheiro tem troco, e o verde só aparece no fim', async ({ page, loja }) => {
  await tocar(page, RECEBER, 'Dividir', '3', '1', '00', 'Pix');
  await expect(falta(page)).toHaveText('Falta R$ 20,00');
  await expect(falta(page)).toHaveCSS('color', 'rgb(200, 62, 34)');
  await mostra(page, { 'Valor desta parte': 'R$ 20,00' });
  await tocar(page, '5', '0', '00', 'Débito');
  await naoDeu(page, 'Falta só R$ 20,00, e apenas o dinheiro tem troco. Digite um valor até esse.');
  await tocar(page, 'Dinheiro');
  await expect(aviso(page)).toHaveCount(0);
  await expect(partes(page)).toHaveText(['PixR$ 31,00Tirar', 'DinheiroRecebido R$ 50,00, troco R$ 30,00R$ 20,00Tirar']);
  await expect(falta(page)).toHaveText('Não falta nada.');
  await tocar(page, 'Tirar Pix de R$ 31,00');
  await expect(falta(page)).toHaveText('Falta R$ 31,00');
  // From here on only the keyboard. With nothing typed the part is all that is missing.
  await teclar(page, '1000', 'Enter');
  await naoDeu(page, 'Escolha a forma desta parte.');
  for (const nome of ['Crédito', 'Pix']) await botao(janela(page), nome).press('Enter');
  await teclar(page, 'Enter');
  await deuCerto(page, 'Pedido 48 recebido. Troco de R$ 30,00.');
  expect(loja.enviados).toEqual([[PAGAMENTO, { partes: [{ forma: 'dinheiro', valor_centavos: 2000, recebido_centavos: 5000 }, { forma: 'credito', valor_centavos: 1000 }, { forma: 'pix', valor_centavos: 2100 }] }]]);
});

test('cabem dez partes, voltar desiste da divisão, e um pedido de total zero é pago sem nenhuma parte', async ({ page, loja }) => {
  await tocar(page, RECEBER, 'Dividir', ...Array(10).fill(['1', '00', 'Pix']).flat(), 'Pix');
  await naoDeu(page, 'Cabem até 10 partes. Tire uma e divida de novo.');
  await expect(partes(page)).toHaveCount(10);
  await tocar(page, 'Voltar');
  await expect(aviso(page)).toHaveCount(0);
  await tocar(page, 'Dividir');
  await expect(falta(page)).toHaveText('Falta R$ 51,00');
  loja.pedidos = [pedido(480, 48, 0, 1)];
  await page.reload();
  await tocar(page, RECEBER, 'Concluir');
  await deuCerto(page, 'Pedido 48 recebido.');
  expect(loja.enviados).toEqual([[PAGAMENTO, { partes: [] }]]);
});

test('enquanto envia, nenhum botão nem tecla repete, o valor não muda e a janela não fecha', async ({ page, loja }) => {
  const soltar = segurar(loja.desvios, PAGAMENTO);
  await tocar(page, RECEBER, 'Dinheiro com troco', 'R$ 60,00', 'Concluir');
  await expect(janela(page).getByText('Enviando…')).toBeVisible();
  await teclar(page, 'Enter', '9', 'Escape', 'Enter');
  const concluir = janela(page).getByText('Concluir', { exact: true });
  await concluir.tap({ force: true });
  await concluir.dispatchEvent('click');
  await mostra(page, { Recebido: 'R$ 60,00' });
  loja.desvios = {};
  soltar();
  await deuCerto(page, 'Pedido 48 recebido. Troco de R$ 9,00.');
  expect(loja.enviados).toEqual([enviou('dinheiro', 6000)]);
});

test('sem resposta a tela diz que não sabe se entrou e só oferece mandar o mesmo de novo, que não entra duas vezes', async ({ page, loja }) => {
  // A connection that hangs is as good as lost: the test shortens the wait.
  await page.addInitScript(() => { const esperar = AbortSignal.timeout; AbortSignal.timeout = (prazo) => esperar.call(AbortSignal, prazo / 50); });
  await page.reload();
  segurar(loja.desvios, PAGAMENTO);
  await tocar(page, RECEBER, 'Dinheiro com troco', 'R$ 60,00', 'Concluir');
  for (const [i, desvio] of [FORA_DO_AR, recusa(500, 'Erro'), 'gravou e caiu' as const].entries()) {
    await expect(janela(page).getByRole('status').filter({ hasText: SEM_RESPOSTA })).toBeVisible();
    loja.desvios[PAGAMENTO] = desvio;
    await teclar(page, '1', 'Enter');
    await tocar(page, 'Tentar de novo');
    await expect.poll(() => loja.enviados.length).toBe(i + 2);
  }
  await naoSabe(page, SEM_RESPOSTA);
  const soltar = segurar(loja.desvios, PAGAMENTO);
  await tocar(page, 'Tentar de novo');
  await expect(janela(page).getByRole('button')).toHaveText(['Fechar']); // on its way, it cannot be sent once more
  soltar();
  await deuCerto(page, 'Pedido 48 recebido. Troco de R$ 9,00.');
  expect(loja.enviados).toEqual(Array(5).fill(enviou('dinheiro', 6000)));
});

test('quem fecha a janela sem saber, ou depois de uma recusa, encontra a lista como está na API', async ({ page, loja }) => {
  loja.desvios[PAGAMENTO] = 'gravou e caiu';
  await tocar(page, RECEBER, 'Pix');
  await naoSabe(page, SEM_RESPOSTA);
  await teclar(page, 'Escape');
  await expect(aReceber(page)).toHaveCount(2);
  await expect(titulo(page)).toBeFocused();
  // Paid in another device while this window was open: the forms stay, because the register is open.
  loja.desvios['pedidos/470/pagamento'] = PAGO_DE_OUTRA_FORMA;
  await tocar(page, OUTRO, 'Pix');
  await naoDeu(page, 'Este pedido já foi pago de outra forma, e nada mudou.');
  await expect(botao(janela(page), 'Dinheiro exato')).toBeVisible();
  loja.pedidos = [];
  await tocar(page, 'Fechar');
  await expect(page.getByText(VAZIA)).toBeVisible();
});

test('sem caixa aberto, receber abre o caixa na mesma janela e volta ao pagamento, também se ele fechou no meio', async ({ page, loja }) => {
  loja.caixa = null;
  await page.reload();
  await tocar(page, RECEBER, '8', '0', '00', 'Abrir caixa com R$ 80,00');
  await deuCerto(page, 'Caixa aberto por Davi Reis, com R$ 80,00 na gaveta. Agora receba o pagamento.');
  loja.caixa = null;
  await tocar(page, 'Pix');
  await naoDeu(page, 'O caixa está fechado, e o pagamento não foi gravado.');
  // Someone opened it before: the screen goes on with that one and says how much it has.
  loja.caixa = { id: 9, aberto_em: '2026-12-28T22:00:00Z', aberto_por: 'Bia Lima', fundo_centavos: 5000 };
  await teclar(page, '100', 'Enter');
  await deuCerto(page, 'Caixa aberto por Bia Lima, com R$ 50,00 na gaveta. Agora receba o pagamento.');
  await tocar(page, 'Fechar');
  await expect(page.getByText('Aberto por Bia Lima')).toBeVisible();
  await tocar(page, RECEBER, 'Pix');
  await deuCerto(page, 'Pedido 48 recebido.');
  expect(loja.enviados).toEqual([['caixa/abrir', { fundo_centavos: 8000 }], enviou('pix'), ['caixa/abrir', { fundo_centavos: 100 }], enviou('pix')]);
});

test('na venda, a mesma janela registra o pedido e depois recebe: o que falha em cada parte tem a sua frase, e tentar de novo não registra dois', async ({ page, loja, api }) => {
  await page.goto('/galeria');
  api.respostas['/api/pedidos'] = recusa(409, 'O total mudou.');
  await tocar(page, 'Receber a venda', 'Pix');
  await expect(aviso(page).filter({ hasText: 'O pedido não foi confirmado. O total mudou.' })).toBeVisible();
  api.respostas['/api/pedidos'] = null;
  await tocar(page, 'Pix');
  await naoSabe(page, `${SEM_RESPOSTA} O pedido não foi confirmado.`);
  api.respostas['/api/pedidos'] = { json: loja.pedidos[2] };
  loja.desvios[PAGAMENTO] = 'gravou e caiu';
  await tocar(page, 'Tentar de novo');
  await naoSabe(page, `${SEM_RESPOSTA} O pedido 48 já está registrado.`);
  loja.desvios = {};
  await tocar(page, 'Tentar de novo');
  await expect(page.getByText('Venda: Pedido 48 recebido.')).toBeVisible();
  const registros = api.pedidos.filter((cada) => cada.url().endsWith('/api/pedidos')).map((cada) => cada.postDataJSON());
  expect(registros).toEqual(Array(4).fill(registros[0]));
  expect(loja.enviados).toEqual(Array(2).fill(enviou('pix')));
});
