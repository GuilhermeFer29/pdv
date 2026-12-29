import { expect, type Page } from '@playwright/test';
import { abrir, botao, conferirTela, deuCerto, janela, linhas, naoSabe, pedido, segurar, semSaber, teclar, tocar, test, valor } from './caixa';
import { aviso, FORA_DO_AR, recusa } from './simulacao';

const SEM_RESPOSTA = 'Não sabemos se o pagamento entrou.';
const PAGAMENTO = 'pedidos/480/pagamento';
const exato = (forma: string) => [PAGAMENTO, { partes: [{ forma, valor_centavos: 5100 }] }];
const comTroco = (recebido_centavos: number) => [PAGAMENTO, { partes: [{ forma: 'dinheiro', valor_centavos: 5100, recebido_centavos }] }];
const falta = (page: Page) => janela(page).getByRole('status').filter({ hasText: /falta/i });
const partes = (page: Page) => janela(page).getByRole('list', { name: 'Partes' }).getByRole('listitem');
/** Opens the payment of the order 48, of R$ 51,00, by touch. */
const receber = async (page: Page) => {
  await botao(page, 'Receber pedido 48').tap();
  await expect(janela(page).getByRole('heading')).toHaveText('Receber pedido 48');
};

test.beforeEach(({ page, loja: _ }) => abrir(page));

for (const width of [1366, 1024]) {
  test(`em ${width} px, cada passo do pagamento cumpre as regras do design e cabe na tela, e o verde só aparece em concluir`, async ({ page, loja }) => {
    await page.setViewportSize({ width, height: 768 });
    await receber(page);
    await expect(valor(page, 'Total')).toHaveText('R$ 51,00');
    await conferirTela(page, janela(page), []);
    for (const nome of ['Dinheiro exato', 'Pix', 'Débito', 'Crédito', 'Dinheiro com troco', 'Dividir']) await expect(botao(janela(page), nome)).toHaveCSS('height', '64px');
    await tocar(page, 'Dinheiro com troco', 'R$ 60,00');
    await conferirTela(page, janela(page), ['Concluir']);
    if (width === 1366) await page.screenshot({ path: '../docs/telas/pagamento.png', animations: 'disabled' });
    await teclar(page, '99999', 'Enter');
    await conferirTela(page, janela(page), ['Concluir com R$ 999,99']);
    await tocar(page, 'Corrigir o valor', 'Voltar', 'Dividir');
    await teclar(page, '1000');
    for (const nome of ['Dinheiro', 'Pix', 'Débito', 'Crédito']) await expect(botao(janela(page), nome)).toHaveCSS('height', '64px');
    await tocar(page, 'Pix');
    await teclar(page, '1000');
    await tocar(page, 'Débito');
    await conferirTela(page, janela(page), []);
    await tocar(page, 'Dinheiro');
    await conferirTela(page, janela(page), ['Concluir']);
    loja.desvios[PAGAMENTO] = null;
    await tocar(page, 'Concluir');
    await naoSabe(page, SEM_RESPOSTA);
    await conferirTela(page, janela(page), []);
    loja.desvios = {};
    loja.caixa = null;
    await tocar(page, 'Tentar de novo');
    await expect(aviso(page)).toContainText('O caixa está fechado');
    await conferirTela(page, janela(page), ['Abrir caixa com R$ 0,00']);
  });
}

test('um toque recebe em dinheiro exato, Pix, débito e crédito, e a lista e o aviso dizem que o pedido foi recebido', async ({ page, loja }) => {
  for (const [nome, forma] of [['Dinheiro exato', 'dinheiro'], ['Pix', 'pix'], ['Débito', 'debito'], ['Crédito', 'credito']] as const) {
    loja.pedidos = [pedido(470, 47, 900, 9), pedido(480, 48, 5100, 8)];
    await page.reload();
    await receber(page);
    await tocar(page, nome);
    await deuCerto(page, 'Pedido 48 recebido.');
    await expect(janela(page)).toHaveCount(0);
    await expect(linhas(page)).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused(); // the button that opened the window went away with its order
    expect(loja.enviados.at(-1)).toEqual(exato(forma));
  }
  expect(loja.enviados).toHaveLength(4);
});

test('dinheiro com troco: os atalhos das notas e o teclado dizem o recebido, a tela mostra o troco, e o aviso repete o que a API calculou', async ({ page, loja }) => {
  await receber(page);
  await tocar(page, 'Dinheiro com troco');
  await expect(janela(page).getByRole('button', { name: /^R\$/ })).toHaveText(['R$ 55,00', 'R$ 60,00', 'R$ 100,00']);
  await expect(valor(page, 'Falta')).toHaveText('R$ 51,00');
  await tocar(page, 'Concluir');
  await expect(aviso(page)).toHaveText('Não deu certo. Falta R$ 51,00. Digite quanto o cliente entregou.');
  await tocar(page, 'R$ 100,00');
  await expect(valor(page, 'Troco')).toHaveText('R$ 49,00');
  await expect(valor(page, 'Troco')).toHaveCSS('font-size', '40px');
  await expect(aviso(page)).toHaveCount(0);
  // A key after a shortcut starts another value.
  await tocar(page, '7', '0', '00');
  await expect(valor(page, 'Recebido')).toHaveText('R$ 70,00');
  await expect(valor(page, 'Troco')).toHaveText('R$ 19,00');
  loja.desvios[PAGAMENTO] = { json: { ...pedido(480, 48, 5100, 8), pagamentos: [{ forma: 'dinheiro', valor_centavos: 5100, troco_centavos: 1890 }] } };
  await tocar(page, 'Concluir');
  await deuCerto(page, 'Pedido 48 recebido. Troco de R$ 18,90.');
  expect(loja.enviados).toEqual([comTroco(7000)]);
});

test('só com o teclado: os números digitam de qualquer lugar da janela, Enter conclui, também com o foco numa tecla ou depois de um atalho, e Esc fecha', async ({ page, loja }) => {
  const abrirTroco = async () => {
    await botao(page, 'Receber pedido 48').press('Enter');
    await botao(janela(page), 'Dinheiro com troco').press('Enter');
  };
  await abrirTroco();
  await teclar(page, '6000');
  await expect(valor(page, 'Troco')).toHaveText('R$ 9,00');
  await teclar(page, 'Escape');
  await expect(janela(page)).toHaveCount(0);
  await expect(botao(page, 'Receber pedido 48')).toBeFocused();

  await abrirTroco();
  await expect(valor(page, 'Recebido')).toHaveText('R$ 0,00');
  await teclar(page, 'Enter', '51000', 'Backspace');
  await tocar(page, '1', '7');
  await teclar(page, 'Backspace', 'Backspace', 'Enter');
  await deuCerto(page, 'Pedido 48 recebido.');
  loja.pedidos = [pedido(480, 48, 5100, 8)];
  await page.reload();
  await abrirTroco();
  await botao(janela(page), 'R$ 55,00').press('Enter');
  await teclar(page, 'Enter');
  await deuCerto(page, 'Pedido 48 recebido. Troco de R$ 4,00.');
  expect(loja.enviados).toEqual([comTroco(5100), comTroco(5500)]);
});

test('um recebido maior que 10 vezes o total pergunta antes, e o Enter do leitor de código não responde nem recebe', async ({ page, loja }) => {
  await receber(page);
  // At the first step nothing is chosen: a code that is read there pays nothing, and neither does an Enter that is held down.
  await teclar(page, '7891000100103', 'Enter');
  await botao(janela(page), 'Dinheiro com troco').focus();
  for (let vez = 0; vez < 3; vez += 1) await page.keyboard.down('Enter');
  await expect(aviso(page)).toHaveCount(0);
  await page.keyboard.up('Enter');
  await teclar(page, '51001', 'Enter', 'Enter');
  await expect(janela(page)).toContainText('O cliente entregou R$ 510,01 para pagar R$ 51,00? Confira antes de concluir.');
  await expect(botao(janela(page), 'Concluir')).toHaveCount(0);
  await teclar(page, '99');
  await tocar(page, 'Corrigir o valor');
  await expect(valor(page, 'Recebido')).toHaveText('R$ 510,01');
  await tocar(page, 'Concluir');
  expect(loja.enviados).toEqual([]);
  await teclar(page, 'Tab', 'Tab');
  await expect(botao(janela(page), 'Concluir com R$ 510,01')).toBeFocused();
  await tocar(page, 'Corrigir o valor', 'Apagar o último algarismo', '0', 'Concluir');
  await deuCerto(page, 'Pedido 48 recebido. Troco de R$ 459,00.');
  expect(loja.enviados).toEqual([comTroco(51_000)]);
});

test('dividir: cada parte vira uma linha que se tira, "Falta" fica até zerar, só o dinheiro tem troco, e o verde só aparece no fim', async ({ page, loja }) => {
  await receber(page);
  await tocar(page, 'Dividir');
  await expect(falta(page)).toHaveText('Falta R$ 51,00');
  await tocar(page, '3', '1', '00', 'Pix');
  await expect(falta(page)).toHaveText('Falta R$ 20,00');
  await expect(falta(page)).toHaveCSS('color', 'rgb(200, 62, 34)');
  await expect(valor(page, 'Valor desta parte')).toHaveText('R$ 20,00');
  await tocar(page, '5', '0', '00', 'Débito');
  await expect(aviso(page)).toHaveText('Não deu certo. Falta só R$ 20,00, e apenas o dinheiro tem troco. Digite um valor até esse.');
  await tocar(page, 'Dinheiro');
  await expect(partes(page)).toHaveText(['PixR$ 31,00Tirar', 'DinheiroRecebido R$ 50,00, troco R$ 30,00R$ 20,00Tirar']);
  await expect(falta(page)).toHaveText('Não falta nada.');
  await expect(aviso(page)).toHaveCount(0);
  await tocar(page, 'Tirar Pix de R$ 31,00');
  await expect(falta(page)).toHaveText('Falta R$ 31,00');
  // From here on only the keyboard. With nothing typed the part is all that is missing.
  await teclar(page, '1000', 'Enter');
  await expect(aviso(page)).toHaveText('Não deu certo. Escolha a forma desta parte.');
  await botao(janela(page), 'Crédito').press('Enter');
  await teclar(page, 'Enter', 'Enter');
  await expect(janela(page)).toHaveCount(0);
  await deuCerto(page, 'Pedido 48 recebido. Troco de R$ 30,00.');
  expect(loja.enviados).toEqual([[PAGAMENTO, { partes: [{ forma: 'dinheiro', valor_centavos: 2000, recebido_centavos: 5000 }, { forma: 'credito', valor_centavos: 1000 }, { forma: 'credito', valor_centavos: 2100 }] }]]);
});

test('cabem dez partes, voltar desiste da divisão, e um pedido de total zero é pago sem nenhuma parte', async ({ page, loja }) => {
  await receber(page);
  await tocar(page, 'Dividir');
  for (let vez = 0; vez < 10; vez += 1) await tocar(page, '1', '00', 'Pix');
  await tocar(page, 'Pix');
  await expect(aviso(page)).toHaveText('Não deu certo. Cabem até 10 partes. Tire uma e divida de novo.');
  await expect(partes(page)).toHaveCount(10);
  await tocar(page, 'Voltar');
  await expect(aviso(page)).toHaveCount(0);
  await tocar(page, 'Dividir');
  await expect(falta(page)).toHaveText('Falta R$ 51,00');
  loja.pedidos = [pedido(490, 49, 0, 1)];
  await page.reload();
  await botao(page, 'Receber pedido 49').tap();
  await expect(janela(page)).toContainText('Este pedido não tem nada a receber.');
  await tocar(page, 'Concluir');
  await deuCerto(page, 'Pedido 49 recebido.');
  expect(loja.enviados).toEqual([['pedidos/490/pagamento', { partes: [] }]]);
});

test('enquanto envia, nenhum botão nem tecla repete, o valor não muda e a janela não fecha', async ({ page, loja }) => {
  await receber(page);
  await tocar(page, 'Dinheiro com troco', 'R$ 60,00');
  const soltar = segurar(loja, PAGAMENTO);
  await botao(janela(page), 'Concluir').dispatchEvent('click');
  await expect(janela(page).getByText('Enviando…')).toBeVisible();
  await teclar(page, 'Enter', '9', 'Escape', 'Enter');
  await janela(page).getByText('Concluir', { exact: true }).tap({ force: true });
  await janela(page).getByText('Concluir', { exact: true }).dispatchEvent('click');
  await expect(janela(page)).toBeVisible();
  await expect(valor(page, 'Recebido')).toHaveText('R$ 60,00');
  soltar();
  await deuCerto(page, 'Pedido 48 recebido. Troco de R$ 9,00.');
  expect(loja.enviados).toEqual([comTroco(6000)]);
});

test('sem resposta a tela diz que não sabe se entrou e só oferece mandar o mesmo de novo, que não entra duas vezes', async ({ page, loja }) => {
  // The connection that hangs is as good as lost: the test shortens the wait.
  await page.addInitScript(() => { const esperar = AbortSignal.timeout; AbortSignal.timeout = (prazo) => esperar.call(AbortSignal, prazo / 50); });
  await page.reload();
  await receber(page);
  await tocar(page, 'Dinheiro com troco', 'R$ 60,00');
  loja.desvios[PAGAMENTO] = new Promise(() => {});
  await tocar(page, 'Concluir');
  for (const desvio of [FORA_DO_AR, recusa(500, 'Erro'), 'entrou e caiu'] as const) {
    await expect(janela(page).getByRole('status').filter({ hasText: SEM_RESPOSTA })).toBeVisible();
    await expect(janela(page).getByRole('button')).toHaveText(['Fechar', 'Tentar de novo']);
    loja.desvios[PAGAMENTO] = desvio;
    const antes = loja.enviados.length;
    await teclar(page, '1', 'Enter');
    await tocar(page, 'Tentar de novo');
    await expect.poll(() => loja.enviados.length).toBe(antes + 1);
  }
  await naoSabe(page, SEM_RESPOSTA);
  const soltar = segurar(loja, PAGAMENTO);
  await tocar(page, 'Tentar de novo');
  await expect(janela(page).getByRole('button')).toHaveText(['Fechar']); // on its way, it cannot be sent once more
  soltar();
  await deuCerto(page, 'Pedido 48 recebido. Troco de R$ 9,00.');
  expect(loja.enviados).toEqual(Array(5).fill(comTroco(6000)));
});

test('quem fecha a janela sem saber, ou depois de uma recusa, encontra a lista como está na API', async ({ page, loja }) => {
  await receber(page);
  loja.desvios[PAGAMENTO] = 'entrou e caiu';
  await tocar(page, 'Pix');
  await naoSabe(page, SEM_RESPOSTA);
  await teclar(page, 'Escape');
  await expect(linhas(page)).toHaveCount(2);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

  // Paid in another device while this window was open: the sentence of the API is shown, the forms stay, and the register is open.
  loja.desvios = { 'pedidos/470/pagamento': recusa(409, 'Este pedido já foi pago de outra forma, e nada mudou.') };
  await botao(page, 'Receber pedido 47').tap();
  await tocar(page, 'Pix');
  await expect(aviso(page)).toHaveText('Não deu certo. Este pedido já foi pago de outra forma, e nada mudou.');
  await expect(botao(janela(page), 'Dinheiro exato')).toBeVisible();
  loja.pedidos = [];
  await tocar(page, 'Fechar');
  await expect(page.getByText('Nenhum pedido a receber. O que ficar para pagar depois aparece aqui.')).toBeVisible();
});

test('sem caixa aberto, receber abre o caixa na mesma janela e volta ao pagamento, também se ele fechou no meio', async ({ page, loja }) => {
  loja.caixa = null;
  await page.reload();
  await receber(page);
  await expect(janela(page)).toHaveCount(1);
  await tocar(page, '8', '0', '00', 'Abrir caixa com R$ 80,00');
  await deuCerto(page, 'Caixa aberto por Davi Reis, com R$ 80,00 na gaveta. Agora receba o pagamento.');
  loja.caixa = null;
  await tocar(page, 'Pix');
  await expect(aviso(page)).toHaveText('Não deu certo. O caixa está fechado, e o pagamento não foi gravado.');
  // Someone opened it before: the screen goes on with that one and says how much it has.
  loja.caixa = { id: 9, aberto_em: '2026-12-28T22:00:00Z', aberto_por: 'Bia Lima', fundo_centavos: 5000 };
  await teclar(page, '100', 'Enter');
  await deuCerto(page, 'Caixa aberto por Bia Lima, com R$ 50,00 na gaveta. Agora receba o pagamento.');
  await tocar(page, 'Fechar');
  await expect(page.getByText('Aberto por Bia Lima')).toBeVisible();
  await receber(page);
  await tocar(page, 'Pix');
  await deuCerto(page, 'Pedido 48 recebido.');
  expect(loja.enviados).toEqual([['caixa/abrir', { fundo_centavos: 8000 }], exato('pix'), ['caixa/abrir', { fundo_centavos: 100 }], exato('pix')]);
});

test('na venda, a mesma janela registra o pedido e depois recebe: o que falha em cada parte tem a sua frase, e tentar de novo não registra dois', async ({ page, loja, api }) => {
  await page.goto('/galeria');
  await botao(page, 'Receber a venda').tap();
  api.respostas['/api/pedidos'] = recusa(409, 'O total mudou.');
  await tocar(page, 'Pix');
  await expect(janela(page).getByRole('alert')).toHaveText('Não deu certo. O pedido não foi registrado, e nada foi recebido. O total mudou.');
  api.respostas['/api/pedidos'] = null;
  await tocar(page, 'Pix');
  await naoSabe(page, SEM_RESPOSTA);
  api.respostas['/api/pedidos'] = { json: loja.pedidos[2] };
  loja.desvios[PAGAMENTO] = 'entrou e caiu';
  await tocar(page, 'Tentar de novo');
  await expect(janela(page).getByRole('status').filter({ hasText: 'Atenção.' })).toHaveText(semSaber(`${SEM_RESPOSTA} O pedido 48 já está registrado.`));
  loja.desvios = {};
  await tocar(page, 'Tentar de novo');
  await expect(page.getByText('Vendas recebidas: Pedido 48 recebido.')).toBeVisible();
  const registros = api.pedidos.filter((cada) => cada.url().endsWith('/api/pedidos')).map((cada) => cada.postDataJSON());
  expect(registros).toEqual(Array(4).fill(registros[0]));
  expect(loja.enviados).toEqual(Array(2).fill(exato('pix')));
});
