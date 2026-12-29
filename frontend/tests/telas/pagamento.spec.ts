import { expect } from '@playwright/test';
import { abrir, aReceber, conferirPassos, digitar, insistir, ler, pedido, test, tocar, VAZIA } from './caixa';
import { botao, janela, segurar, titulo } from './cadastro';
import { aviso, FORA_DO_AR, recusa } from './simulacao';

const [RECEBER, OUTRO] = ['Receber pedido 48', 'Receber pedido 47']; // of R$ 51,00 and R$ 1.234,50
const [PAGAMENTO, RECEBIDO, SEM_RESPOSTA] = ['pedidos/480/pagamento', 'Pedido 48 recebido.', 'Não sabemos se o pagamento entrou.'];
const enviou = (forma: string, recebido_centavos?: number) => [PAGAMENTO, { partes: [{ forma, valor_centavos: 5100, ...(recebido_centavos && { recebido_centavos }) }] }];

test.beforeEach(({ page, loja: _ }) => abrir(page));

for (const width of [1366, 1024]) {
  test(`em ${width} px, cada passo do pagamento cumpre as regras do design e cabe na tela, e o verde só aparece em concluir`, async ({ page, loja }) => {
    const com64 = async (...nomes: string[]) => { for (const nome of nomes) await expect(botao(janela(page), nome)).toHaveCSS('height', '64px'); };
    await page.setViewportSize({ width, height: 768 });
    await conferirPassos(page, [RECEBER]);
    await expect(janela(page).getByRole('heading')).toHaveText(RECEBER);
    await com64('Dinheiro exato', 'Pix', 'Débito', 'Crédito', 'Dinheiro com troco', 'Dividir');
    await conferirPassos(page, [['Dinheiro com troco', 'R$ 60,00'], 'Concluir']);
    if (width === 1366) await page.screenshot({ path: '../docs/telas/pagamento.png', animations: 'disabled' });
    await conferirPassos(page, [['9', '9', '9', '9', '9', 'Concluir'], 'Concluir com R$ 999,99'], [['Corrigir o valor', 'Voltar', 'Dividir', '1', '0', '00', 'Pix', '1', '0', '00', 'Débito']]);
    await com64('Dinheiro', 'Pix', 'Débito', 'Crédito');
    loja.desvios[PAGAMENTO] = null;
    await conferirPassos(page, ['Dinheiro', 'Concluir'], ['Concluir']);
    await ler(page, { duvida: SEM_RESPOSTA });
    Object.assign(loja, { desvios: {}, caixa: null });
    await conferirPassos(page, ['Tentar de novo', 'Abrir caixa com R$ 0,00']);
    loja.enviados = [];
    await insistir(page, 'Abrir caixa com R$ 0,00');
    expect(loja.enviados).toEqual([['caixa/abrir', { fundo_centavos: 0 }]]);
  });

  test(`em ${width} px, insistir no mesmo ponto não recebe: na pergunta, ao voltar e na última parte`, async ({ page, loja }) => {
    await page.setViewportSize({ width, height: 768 });
    await tocar(page, [RECEBER, 'Dinheiro com troco', '6', '0', '0', '0', '00']);
    await insistir(page, 'Concluir');
    await expect(botao(janela(page), 'Concluir')).toBeVisible(); // the third touch was in "Corrigir o valor"
    await tocar(page, ['Voltar', 'Dividir', 'Pix']);
    await insistir(page, 'Voltar'); // where the forms of one touch could be
    for (const nome of ['Dinheiro', 'Pix', 'Débito', 'Crédito']) {
      await tocar(page, ['Fechar', RECEBER, 'Dividir', '3', '1', '00', 'Pix']);
      await insistir(page, nome);
    }
    expect(loja.enviados).toEqual([]);
  });
}

test('um toque recebe em dinheiro exato, Pix, débito e crédito, um pedido de total zero é pago sem nenhuma parte, e a lista e o aviso dizem que o pedido foi recebido', async ({ page, loja }) => {
  for (const nome of ['Dinheiro exato', 'Pix', 'Débito', 'Crédito']) {
    loja.pedidos = [pedido(470, 47, 900, 9), pedido(480, 48, 5100, 8)];
    await page.reload();
    await tocar(page, RECEBER, { valores: { Total: 'R$ 51,00' } });
    await tocar(page, nome, { certo: RECEBIDO, foco: titulo(page) }); // the button that opened the window went away with its order
    await expect(aReceber(page)).toHaveCount(1);
  }
  loja.pedidos = [pedido(480, 48, 0, 1)];
  await page.reload();
  await tocar(page, [RECEBER, 'Concluir'], { certo: RECEBIDO });
  expect(loja.enviados).toEqual([...['dinheiro', 'pix', 'debito', 'credito'].map((forma) => enviou(forma)), [PAGAMENTO, { partes: [] }]]);
});

test('dinheiro com troco: os atalhos das notas e o teclado dizem o recebido, a tela mostra o troco, e o aviso repete o que a API calculou', async ({ page, loja }) => {
  await tocar(page, [RECEBER, 'Dinheiro com troco'], { valores: { Recebido: 'R$ 0,00', Falta: 'R$ 51,00' } });
  await expect(janela(page).getByRole('button', { name: /^R\$/ })).toHaveText(['R$ 55,00', 'R$ 60,00', 'R$ 100,00']);
  await tocar(page, 'Concluir', { errado: 'Falta R$ 51,00. Digite quanto o cliente entregou.' });
  await tocar(page, 'R$ 100,00', { valores: { Recebido: 'R$ 100,00', Troco: 'R$ 49,00' } });
  await expect(janela(page).getByText('R$ 49,00')).toHaveCSS('font-size', '40px');
  await expect(janela(page).getByRole('status').filter({ hasText: 'Troco' })).toHaveText('TrocoR$ 49,00'); // a screen reader says it
  await expect(aviso(page)).toHaveCount(0);
  await tocar(page, ['7', '0', '00'], { valores: { Recebido: 'R$ 70,00', Troco: 'R$ 19,00' } }); // a key after a shortcut starts another value
  loja.desvios[PAGAMENTO] = { json: { numero: 48, pagamentos: [{ troco_centavos: 1890 }] } };
  await tocar(page, 'Concluir', { certo: `${RECEBIDO} Troco de R$ 18,90.` });
  expect(loja.enviados).toEqual([enviou('dinheiro', 7000)]);
});

test('só com o teclado: os números digitam assim que a janela abre, Enter conclui, também com o foco numa tecla ou depois de um atalho, e Esc fecha', async ({ page, loja }) => {
  const abrirTroco = () => botao(page, RECEBER).press('Enter').then(() => botao(janela(page), 'Dinheiro com troco').press('Enter'));
  await abrirTroco();
  await digitar(page, ['6000'], { valores: { Troco: 'R$ 9,00' } });
  await digitar(page, ['Escape'], { foco: botao(page, RECEBER) });
  for (const [ultimo, troco] of [['0', ''], ['R$ 55,00', ' Troco de R$ 4,00.']] as const) {
    loja.pedidos = [pedido(480, 48, 5100, 8)];
    await page.reload();
    await abrirTroco();
    await digitar(page, ['Enter', '510']);
    await botao(janela(page), ultimo).press('Space');
    if (!troco) await botao(janela(page), '7').focus();
    await digitar(page, ['Enter'], { certo: `${RECEBIDO}${troco}` });
  }
  expect(loja.enviados).toEqual([enviou('dinheiro', 5100), enviou('dinheiro', 5500)]);
});

test('um recebido maior que 10 vezes o total pergunta antes, e o Enter do leitor de código não responde nem recebe', async ({ page, loja }) => {
  await tocar(page, RECEBER);
  // At the first step a code that is read pays nothing, and an Enter that is held down only opens the next step.
  await digitar(page, ['7891000100103', 'Enter']);
  await botao(janela(page), 'Dinheiro com troco').focus();
  for (const acao of ['down', 'down', 'down', 'up'] as const) await page.keyboard[acao]('Enter');
  await expect(aviso(page)).toHaveCount(0);
  await digitar(page, ['51000', 'Enter'], { certo: `${RECEBIDO} Troco de R$ 459,00.` });
  await tocar(page, [OUTRO, 'Dinheiro com troco']);
  await digitar(page, ['1234501', 'Enter', 'Enter', '99']);
  await expect(aviso(page)).toHaveText('O cliente entregou R$ 12.345,01 para pagar R$ 1.234,50? Confira antes de concluir.');
  await tocar(page, 'Corrigir o valor', { valores: { Recebido: 'R$ 12.345,01' } });
  await tocar(page, ['1', '3', '0', '0', '0', '00'], { valores: { Recebido: 'R$ 13.000,00' } }); // from zero, and not after the old value
  await tocar(page, 'Concluir');
  await digitar(page, ['Tab', 'Tab'], { foco: botao(janela(page), 'Concluir com R$ 13.000,00') });
  expect(loja.enviados).toHaveLength(1);
  await digitar(page, ['Enter'], { certo: 'Pedido 47 recebido. Troco de R$ 11.765,50.' });
});

test('dividir: cabem dez partes, voltar desiste delas, cada uma é uma linha que se tira, "Falta" fica até zerar, só o dinheiro tem troco, e o verde só aparece no fim', async ({ page, loja }) => {
  await tocar(page, [RECEBER, 'Dividir', ...Array(10).fill(['1', '00', 'Pix']).flat(), 'Pix'], { errado: 'Cabem até 10 partes. Tire uma e divida de novo.', falta: 'Falta R$ 41,00' });
  await tocar(page, ['Voltar', 'Dividir'], { falta: 'Falta R$ 51,00' });
  await expect(aviso(page)).toHaveCount(0);
  await tocar(page, ['3', '1', '00', 'Pix'], { falta: 'Falta R$ 20,00', valores: { 'Valor desta parte': 'R$ 20,00' } });
  await expect(janela(page).getByText('Falta R$ 20,00')).toHaveCSS('color', 'rgb(200, 62, 34)');
  await tocar(page, ['5', '0', '00', 'Débito'], { errado: 'Falta só R$ 20,00, e apenas o dinheiro tem troco. Digite um valor até esse.' });
  await tocar(page, 'Dinheiro', { falta: 'Não falta nada.' });
  await expect(aviso(page)).toHaveCount(0);
  await expect(janela(page).getByRole('list', { name: 'Partes' }).getByRole('listitem')).toHaveText(['PixR$ 31,00Tirar', 'DinheiroRecebido R$ 50,00, troco R$ 30,00R$ 20,00Tirar']);
  await tocar(page, 'Tirar Pix de R$ 31,00', { falta: 'Falta R$ 31,00' });
  // From here on only the keyboard. With nothing typed the part is all that is missing.
  await digitar(page, ['1000', 'Enter'], { errado: 'Escolha a forma desta parte.' });
  for (const nome of ['Crédito', 'Pix']) await botao(janela(page), nome).press('Enter');
  await digitar(page, ['2000000000015', 'Enter'], { valores: { 'Valor desta parte': 'R$ 0,00' } });
  await digitar(page, ['Enter'], { certo: `${RECEBIDO} Troco de R$ 30,00.` });
  expect(loja.enviados).toEqual([[PAGAMENTO, { partes: [{ forma: 'dinheiro', valor_centavos: 2000, recebido_centavos: 5000 }, { forma: 'credito', valor_centavos: 1000 }, { forma: 'pix', valor_centavos: 2100 }] }]]);
});

test('enquanto envia nada repete, muda nem fecha; sem resposta, a tela diz que não sabe se entrou e só oferece mandar o mesmo, que não entra duas vezes', async ({ page, loja }) => {
  // A connection that hangs is as good as lost: the test shortens the wait, to a second and a half.
  await page.addInitScript(() => { const esperar = AbortSignal.timeout; AbortSignal.timeout = (prazo) => esperar.call(AbortSignal, prazo / 10); });
  await page.reload();
  segurar(loja.desvios, PAGAMENTO);
  await tocar(page, [RECEBER, 'Dinheiro com troco', 'R$ 60,00', 'Concluir']);
  await digitar(page, ['Enter', '9', 'Escape', 'Enter']);
  await janela(page).getByText('Concluir', { exact: true }).tap({ force: true });
  await janela(page).getByText('Concluir', { exact: true }).dispatchEvent('click');
  await ler(page, { valores: { Recebido: 'R$ 60,00' } });
  await expect(janela(page).getByText('Enviando…')).toBeVisible();
  for (const [i, desvio] of [FORA_DO_AR, recusa(500, 'Erro'), 'gravou e caiu' as const].entries()) {
    await expect(janela(page).getByRole('status').filter({ hasText: SEM_RESPOSTA })).toBeVisible();
    loja.desvios[PAGAMENTO] = desvio;
    await digitar(page, ['1', 'Enter']);
    await tocar(page, 'Tentar de novo');
    await expect.poll(() => loja.enviados.length).toBe(i + 2);
  }
  await ler(page, { duvida: SEM_RESPOSTA });
  const soltar = segurar(loja.desvios, PAGAMENTO);
  await tocar(page, 'Tentar de novo');
  await expect(janela(page).getByRole('button')).toHaveText(['Fechar']); // on its way, it cannot be sent once more
  soltar();
  await ler(page, { certo: `${RECEBIDO} Troco de R$ 9,00.` });
  expect(loja.enviados).toEqual(Array(5).fill(enviou('dinheiro', 6000)));
});

test('sem caixa aberto, receber abre o caixa na mesma janela e volta ao pagamento, também se ele fechou no meio; quem fecha a janela sem saber, ou depois de uma recusa, encontra a lista como está na API', async ({ page, loja }) => {
  loja.caixa = null;
  await page.reload();
  await tocar(page, [RECEBER, '8', '0', '00', 'Abrir caixa com R$ 80,00'], { certo: 'Caixa aberto por Davi Reis, com R$ 80,00 na gaveta. Agora receba o pagamento.' });
  loja.caixa = null;
  await tocar(page, ['Dinheiro com troco', '9', '9', '9', '00', 'Concluir', 'Concluir com R$ 999,00'], { errado: 'O caixa está fechado, e o pagamento não foi gravado.' });
  // Someone opened it before: the screen goes on with that one and says how much it has.
  loja.caixa = { id: 9, aberto_em: '2026-12-28T22:00:00Z', aberto_por: 'Bia Lima', fundo_centavos: 5000 };
  await digitar(page, ['100', 'Enter', 'Tab', 'Enter'], { certo: 'Caixa aberto por Bia Lima, com R$ 50,00 na gaveta. Agora receba o pagamento.' });
  await tocar(page, 'Fechar');
  await expect(page.getByText('Aberto por Bia Lima')).toBeVisible();
  loja.desvios = { [PAGAMENTO]: 'gravou e caiu', 'pedidos/470/pagamento': recusa(409, 'Este pedido já foi pago de outra forma, e nada mudou.') };
  await tocar(page, [RECEBER, 'Pix'], { duvida: SEM_RESPOSTA });
  expect(loja.enviados).toEqual([['caixa/abrir', { fundo_centavos: 8000 }], enviou('dinheiro', 99_900), ['caixa/abrir', { fundo_centavos: 100 }], enviou('pix')]);
  await digitar(page, ['Escape'], { foco: titulo(page) });
  await expect(aReceber(page)).toHaveCount(2);
  // Paid in another device while this window was open: the forms stay, because the register is open.
  await tocar(page, [OUTRO, 'Pix'], { errado: 'Este pedido já foi pago de outra forma, e nada mudou.' });
  await expect(botao(janela(page), 'Dinheiro exato')).toBeVisible();
  loja.pedidos = [];
  await tocar(page, 'Fechar');
  await expect(page.getByText(VAZIA)).toBeVisible();
});

test('na venda, a mesma janela registra o pedido e depois recebe: o que falha em cada parte tem a sua frase, e tentar de novo não registra dois', async ({ page, loja, api }) => {
  await page.goto('/galeria');
  api.respostas['/api/pedidos'] = recusa(409, 'O total mudou.');
  await tocar(page, ['Receber a venda', 'Pix']);
  await expect(aviso(page).filter({ hasText: 'O pedido não foi confirmado. O total mudou.' })).toBeVisible();
  api.respostas['/api/pedidos'] = null;
  await tocar(page, 'Pix', { duvida: `${SEM_RESPOSTA} O pedido não foi confirmado.` });
  api.respostas['/api/pedidos'] = { json: loja.pedidos[2] };
  loja.desvios[PAGAMENTO] = 'gravou e caiu';
  await tocar(page, 'Tentar de novo', { duvida: `${SEM_RESPOSTA} O pedido 48 já está registrado.` });
  loja.desvios = {};
  await tocar(page, 'Tentar de novo');
  await expect(page.getByText(`Venda: ${RECEBIDO}`)).toBeVisible();
  const registros = api.pedidos.filter((cada) => cada.url().endsWith('/api/pedidos')).map((cada) => cada.postDataJSON());
  expect(registros).toEqual(Array(4).fill(registros[0]));
  expect(loja.enviados).toEqual(Array(2).fill(enviou('pix')));
});
