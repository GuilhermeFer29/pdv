import { expect, type Locator, type Page } from '@playwright/test';
import type { Produto } from '../../src/api/produtos';
import { abrirPronta, botao, conferirErros, conferirTela, deuCerto, fecharSemSalvar, janela, PERGUNTA, salvar, salvarSemConexao, simularLista, teclar } from './cadastro';
import { aviso, DONO, recusa, test as base } from './simulacao';

const SIMPLES: Omit<Produto, 'id' | 'nome'> = {
  categoria_id: 5, codigo_de_barras: null, preco_centavos: 1000, custo_centavos: null, unidade: 'un', tipo: 'unidade', estoque_minimo: 0, vendavel: true, ativo: true, remocoes: [], receita: [], adicionais: [],
  ncm: null, cest: null, origem: null, csosn: null, cclasstrib: null, controla_estoque: true, disponivel: null, situacao: 'ok',
};
const OVO = { nome: 'Ovo', preco_centavos: 300, ingrediente_id: null, quantidade: null };
const BACON_EXTRA = { nome: 'Bacon extra', preco_centavos: 500, ingrediente_id: 41, quantidade: 50 };
const X_BACON: Omit<Produto, 'id'> = { ...SIMPLES, nome: 'X-bacon', tipo: 'composto', receita: [{ ingrediente_id: 40, quantidade: 1000 }, { ingrediente_id: 47, quantidade: 1000 }, { ingrediente_id: 41, quantidade: 50 }], adicionais: [BACON_EXTRA, OVO] };
const PRODUTOS = ([[41, { nome: 'Bacon', unidade: 'kg' }], [43, { nome: 'Mamão', ativo: false }], [42, { nome: 'Melão' }], [44, { nome: 'Misto quente' }], [40, { nome: 'Pão', adicionais: [OVO] }], [45, { nome: 'Pão de queijo' }], [46, { nome: 'Queijo prato' }], [47, { nome: 'queijo' }], [3, X_BACON]] as const).map(([id, campos]) => ({ id, ...SIMPLES, ...campos }));
/** What goes to the API: what it works out by itself is not sent back. */
const enviado = ({ controla_estoque: _c, disponivel: _d, situacao: _s, ...dados }: Omit<Produto, 'id'>) => dados;

const test = base.extend<{ cadastro: Awaited<ReturnType<typeof simularLista>> }>({
  hasTouch: true,
  cadastro: async ({ context, api }, usar) => {
    api.respostas['/api/categorias'] = { json: [{ id: 5, nome: 'Lanches', ordem: 1, controla_estoque: false }] };
    api.respostas['/api/estoque/saldos'] = { json: [] };
    await usar(await simularLista(context, 'produtos', PRODUTOS));
  },
});
const abrir = async (page: Page, produto: string) => {
  await abrirPronta(page, '/produtos', DONO);
  await botao(page, produto).tap();
};
const receita = (page: Page) => janela(page).getByRole('group', { name: 'Receita de uma unidade' });
const adicional = (page: Page, qual: number) => janela(page).getByRole('group', { name: `Adicional ${qual}`, exact: true });
const dentro = (onde: Locator, nome: string) => onde.getByRole('textbox', { name: nome, exact: true });
const tipo = (page: Page, nome: string) => janela(page).getByRole('radiogroup', { name: 'Como é vendido?' }).getByRole('radio', { name: nome });
const [PROCURAR, GASTA] = ['Procurar ingrediente', 'Gasta estoque? Procure o ingrediente'];
/** Touches what the search found with these letters and writes how much of it is spent. */
const escolher = async (onde: Locator, rotulo: string, busca: string, nome: string, quanto = '') => {
  await dentro(onde, rotulo).fill(busca);
  await botao(onde, nome).tap();
  await onde.getByLabel(new RegExp(`^${nome} \\(`)).fill(quanto);
};

for (const width of [1366, 1024]) {
  test(`em ${width} px, a receita e os adicionais cumprem as regras do design, também com o nome mais comprido`, async ({ page, cadastro }) => {
    await page.setViewportSize({ width, height: 768 });
    cadastro.itens = PRODUTOS.map((cada) => (cada.id === 41 || cada.id === 42 ? { ...cada, nome: `${cada.nome}${'X'.repeat(110)}` } : cada));
    await abrir(page, 'X-bacon');
    await dentro(receita(page), PROCURAR).fill('melao');
    await dentro(receita(page), `Bacon${'X'.repeat(110)} (kg)`).fill('');
    await botao(janela(page), 'Pôr adicional').tap();
    await dentro(adicional(page, 3), GASTA).fill('x');
    await expect(dentro(adicional(page, 3), 'Nome')).toHaveAttribute('maxlength', '60'); // the limit of the API
    await salvar(page);
    await expect(aviso(page)).toHaveCount(5); // the quantity, the two searches, the name and the price
    await conferirTela(page, janela(page), ['Salvar produto']);
  });
}

test('só com o teclado o dono monta um produto com ingredientes, achados pelo nome sem acento, e um adicional que gasta estoque', async ({ page, cadastro }) => {
  await abrir(page, 'Misto quente');
  await expect(receita(page)).toHaveCount(0);
  await tipo(page, 'Por unidade').press('ArrowRight');
  await expect(tipo(page, 'Montado com ingredientes')).toBeFocused();
  // Neither what is made of others, nor what is out of use, nor the product itself. The nearest name comes first.
  for (const [busca, achados, frase] of [['', [], ''], ['a', ['Bacon', 'Melão', 'Pão', 'Pão de queijo', 'Queijo prato'], '5 encontrados'], ['queijo', ['queijo', 'Queijo prato', 'Pão de queijo'], '3 encontrados'], ['MÃO', [], 'Nenhum produto por unidade com esse nome.'], ['bacón', ['Bacon'], '1 encontrado'], ['misto', [], 'Nenhum produto por unidade com esse nome.']] as const) {
    await dentro(receita(page), PROCURAR).fill(busca);
    await expect(receita(page).getByRole('listitem')).toHaveText([...achados]);
    await expect(receita(page).getByRole('status')).toHaveText(frase);
  }
  await dentro(receita(page), PROCURAR).fill('');
  await teclar(page, 'pao', 'Tab', 'Enter');
  await expect(dentro(receita(page), 'Pão (un)')).toBeFocused();
  await expect(dentro(receita(page), PROCURAR)).toHaveValue('');
  await teclar(page, '2', 'Tab', 'Tab', 'pao');
  await expect(receita(page).getByRole('listitem')).toHaveText(['Pão de queijo']); // what is already in it is not offered again
  await dentro(receita(page), PROCURAR).fill('BAC');
  await teclar(page, 'Tab', 'Enter', '0,050');
  await botao(janela(page), 'Pôr adicional').press('Enter');
  await expect(dentro(adicional(page, 1), 'Nome')).toBeFocused();
  await teclar(page, ' Bacon extra ', 'Tab', '5', 'Tab', 'bac', 'Tab', 'Enter');
  await expect(dentro(adicional(page, 1), 'Bacon (kg)')).toBeFocused();
  await teclar(page, '0,05');
  await botao(janela(page), 'Salvar produto').press('Enter');
  await deuCerto(page, 'Misto quente alterado.');
  expect(cadastro.enviados).toEqual([['PUT /44', enviado({ ...SIMPLES, nome: 'Misto quente', tipo: 'composto', receita: [{ ingrediente_id: 40, quantidade: 2000 }, { ingrediente_id: 41, quantidade: 50 }], adicionais: [BACON_EXTRA] })]]);
});

test('o que já está na receita e nos adicionais aparece como se escreve, muda, sai e volta para a API, e o resto fica como veio', async ({ page, cadastro }) => {
  await abrir(page, 'X-bacon');
  await expect(tipo(page, 'Montado com ingredientes')).toBeChecked();
  for (const [onde, nome, valor] of [[receita(page), 'Pão (un)', '1'], [receita(page), 'Bacon (kg)', '0,050'], [adicional(page, 1), 'Nome', 'Bacon extra'], [adicional(page, 1), 'Preço (R$)', '5,00'], [adicional(page, 1), 'Bacon (kg)', '0,050']] as const) await expect(dentro(onde, nome)).toHaveValue(valor);
  await salvar(page, 'X-bacon alterado.'); // nothing was touched, and nothing changes
  await botao(page, 'X-bacon').tap();
  await botao(receita(page), 'Tirar queijo').press('Enter'); // the one in the middle: what is taken out gives the focus to what comes next
  await expect(dentro(receita(page), PROCURAR)).toBeFocused();
  await dentro(receita(page), 'Bacon (kg)').fill('0,06');
  await botao(adicional(page, 1), 'Tirar Bacon').press('Enter');
  await expect(dentro(adicional(page, 1), GASTA)).toBeFocused();
  await escolher(adicional(page, 1), GASTA, 'melao', 'Melão', '0,5');
  await botao(janela(page), 'Tirar adicional 2').press('Enter');
  await expect(botao(janela(page), 'Pôr adicional')).toBeFocused();
  await salvar(page, 'X-bacon alterado.');
  await botao(page, 'X-bacon').tap(); // sold by the unit again, it has no recipe, and what was typed is still there while the window is open
  await tipo(page, 'Por unidade').tap();
  await expect(receita(page)).toHaveCount(0);
  await tipo(page, 'Montado com ingredientes').tap();
  await expect(dentro(receita(page), 'Bacon (kg)')).toHaveValue('0,060');
  await tipo(page, 'Por unidade').tap();
  await salvar(page, 'X-bacon alterado.');
  const mudado = { ...X_BACON, receita: [{ ingrediente_id: 40, quantidade: 1000 }, { ingrediente_id: 41, quantidade: 60 }], adicionais: [{ ...BACON_EXTRA, ingrediente_id: 42, quantidade: 500 }] };
  expect(cadastro.enviados).toEqual([X_BACON, mudado, { ...mudado, tipo: 'unidade' as const, receita: [] }].map((dados) => ['PUT /3', enviado(dados)]));
});

test('o que falta ou está errado aparece embaixo de cada campo antes de enviar', async ({ page, cadastro }) => {
  await abrir(page, 'Pão');
  await tipo(page, 'Montado com ingredientes').tap();
  await salvar(page);
  await expect(dentro(receita(page), PROCURAR)).toHaveAccessibleDescription('Escolha pelo menos um ingrediente.');
  await expect(dentro(receita(page), PROCURAR)).toBeFocused();
  await escolher(receita(page), PROCURAR, 'bacon', 'Bacon');
  await botao(janela(page), 'Pôr adicional').tap();
  await escolher(adicional(page, 2), GASTA, 'melao', 'Melão');
  const [quanto, zero, preco, pendente] = ['Digite só o número, como 2 ou 0,050.', 'Digite uma quantidade maior que zero.', 'Digite o preço, como 5,00.', 'Toque no ingrediente achado ou apague a busca.'];
  await conferirErros(page, [
    [dentro(receita(page), 'Bacon (kg)'), quanto, ['', '50g', '1.250'], '1'], [dentro(receita(page), 'Bacon (kg)'), zero, ['0'], '0,05'],
    [dentro(adicional(page, 2), 'Nome'), 'Digite o nome.', ['', ' '], 'Melão'], [dentro(adicional(page, 2), 'Nome'), 'Este produto já tem um adicional com esse nome.', [' OVO'], 'Melão'],
    [dentro(adicional(page, 2), 'Preço (R$)'), preco, ['', 'cinco'], '1'], [dentro(adicional(page, 2), 'Preço (R$)'), 'O maior preço é R$ 999.999,99.', ['1000000'], '0'],
    [dentro(adicional(page, 2), 'Melão (un)'), quanto, ['', '-1'], '1'], [dentro(adicional(page, 2), 'Melão (un)'), zero, ['0'], '0,5'],
    [dentro(receita(page), PROCURAR), pendente, ['Melão', 'xis'], ' '], [dentro(adicional(page, 1), GASTA), pendente, ['Melão'], ''],
  ]);
  await botao(adicional(page, 2), 'Tirar Melão').tap();
  await expect(dentro(adicional(page, 2), GASTA)).toHaveValue('');
  expect(cadastro.enviados).toEqual([]);
});

test('o texto da busca é da ficha: fechar pergunta, e tirar um adicional não o passa para o seguinte', async ({ page, cadastro }) => {
  await abrir(page, 'X-bacon');
  await dentro(adicional(page, 2), GASTA).fill('Melão');
  await teclar(page, 'Escape');
  await expect(janela(page)).toContainText(PERGUNTA);
  await botao(janela(page), 'Continuar editando').tap();
  await expect(dentro(adicional(page, 2), GASTA)).toHaveValue('Melão');
  await botao(janela(page), 'Pôr adicional').tap();
  await botao(janela(page), 'Tirar adicional 2').tap();
  await expect(dentro(adicional(page, 2), GASTA)).toHaveValue('');
  await botao(janela(page), 'Tirar adicional 2').tap();
  await dentro(receita(page), PROCURAR).fill('Melão'); // sold by the unit it has no recipe, so what was left in its search, out of the screen, stops nothing
  await tipo(page, 'Por unidade').tap();
  await salvar(page, 'X-bacon alterado.');
  expect(cadastro.enviados).toEqual([['PUT /3', enviado({ ...X_BACON, tipo: 'unidade', receita: [], adicionais: [BACON_EXTRA] })]]);
});

test('o que só a API sabe aparece no lugar certo, e nem a recusa nem a falta de conexão perdem o que foi digitado', async ({ page, cadastro }) => {
  const [movimento, usado, composto] = ['Produto que já teve movimento no estoque não troca de unidade nem vira composto: cadastre um produto novo e desative este', 'Produto que já é ingrediente de outro não pode virar composto', 'Produto composto não é ingrediente de outro produto'];
  const recusar = async (frase: string, alvo: Locator) => {
    cadastro.desvios.PUT = recusa(422, frase);
    await salvar(page);
    await expect(alvo).toHaveAccessibleDescription(frase);
    await expect(alvo.and(page.locator(':focus')).or(alvo.locator(':focus'))).toHaveCount(1);
    await expect(aviso(page)).toHaveText([frase]);
  };
  await abrir(page, 'Pão');
  const [comoVende, unidade] = ['Como é vendido?', 'Unidade'].map((nome) => janela(page).getByRole('radiogroup', { name: nome })) as [Locator, Locator];
  await tipo(page, 'Montado com ingredientes').tap();
  await escolher(receita(page), PROCURAR, 'bacon', 'Bacon', '0,05');
  await recusar(movimento, comoVende);
  await recusar(usado, comoVende);
  await recusar(composto, dentro(receita(page), PROCURAR));
  await tipo(page, 'Por unidade').tap();
  await unidade.getByRole('radio', { name: 'kg' }).tap();
  await recusar(movimento, unidade);
  await unidade.getByRole('radio', { name: 'un', exact: true }).tap();
  await expect(aviso(page)).toHaveCount(0);
  await escolher(adicional(page, 1), GASTA, 'bacon', 'Bacon', '0,03');
  await recusar(composto, dentro(adicional(page, 1), 'Bacon (kg)'));
  await tipo(page, 'Montado com ingredientes').tap(); // with the two of them there is no telling which one it is about, so it goes above the save button
  await salvar(page);
  await expect(aviso(page)).toHaveText([`Não deu certo. ${composto}`]);
  cadastro.desvios.PUT = null;
  await salvarSemConexao(page);
  cadastro.desvios = {};
  await salvar(page, 'Pão alterado.');
  expect(cadastro.enviados.at(-1)).toEqual(['PUT /40', enviado({ ...SIMPLES, nome: 'Pão', tipo: 'composto', receita: [{ ingrediente_id: 41, quantidade: 50 }], adicionais: [{ ...OVO, ingrediente_id: 41, quantidade: 30 }] })]);
});

test('a receita e os adicionais param no limite da API, e fechar com algo mudado pergunta antes', async ({ page, cadastro }) => {
  const muitos = Array.from({ length: 41 }, (_, i) => ({ ...SIMPLES, id: 200 + i, nome: `Tempero ${40 - i}` }));
  cadastro.itens = [...muitos, { ...X_BACON, id: 3, receita: muitos.slice(0, 39).map(({ id }) => ({ ingrediente_id: id, quantidade: 1000 })), adicionais: Array.from({ length: 39 }, (_, i) => ({ ...OVO, nome: `Ovo ${i}` })) }];
  await abrir(page, 'X-bacon');
  await escolher(receita(page), PROCURAR, 'tempero 0', 'Tempero 0');
  await expect(dentro(receita(page), PROCURAR)).toHaveCount(0);
  await expect(janela(page)).toContainText('Cabem até 40 ingredientes.');
  await botao(janela(page), 'Pôr adicional').tap();
  await expect(botao(janela(page), 'Pôr adicional')).toBeDisabled();
  await expect(janela(page)).toContainText('Cabem até 40 adicionais.');
  await fecharSemSalvar(page);
  await botao(page, 'Tempero 0').tap();
  await tipo(page, 'Montado com ingredientes').tap();
  await dentro(receita(page), PROCURAR).fill('tempero 1');
  await expect(receita(page).getByRole('listitem')).toHaveText([1, 19, 18, 17, 16, 15].map((qual) => `Tempero ${qual}`)); // the exact name is the last of the eleven in the list of the API
  await expect(receita(page).getByRole('status')).toHaveText('11 encontrados. Digite mais para achar outro.');
  expect(cadastro.enviados).toEqual([]);
});
