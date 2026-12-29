import type { Categoria, DadosDoProduto, Produto } from '../../api/produtos';
import type { Comparados } from '../../cadastro';
import { digitarQuantidade, formatarDinheiro, formatarQuantidade } from '../../formato';
import type { FichaDeProduto } from './CamposDoProduto';

/** What the person reads about each field of a product that was changed in another device. The tax codes are in no window, so they are not here. */
export function compararProduto(categorias: readonly Categoria[], produtos: readonly Produto[]): Comparados<FichaDeProduto, DadosDoProduto> {
  const simOuNao = (valor: boolean) => (valor ? 'sim' : 'não');
  const gastar = (numero: number, quantidade: number) => { const { nome, unidade } = produtos.find(({ id }) => id === numero) ?? { nome: 'um ingrediente novo', unidade: 'un' }; return `${formatarQuantidade(quantidade, unidade)} de ${nome}`; };
  return {
    nome: ['Nome', String], unidade: ['Unidade', String], codigo_de_barras: ['Código de barras', (codigo) => codigo ?? '', 'codigo'],
    categoria_id: ['Categoria', (numero) => (numero === null ? 'Sem categoria' : categorias.find(({ id }) => id === numero)?.nome ?? 'uma categoria nova'), 'categoria'],
    preco_centavos: ['Preço', (centavos) => formatarDinheiro(centavos), 'preco'], custo_centavos: ['Preço de custo', (centavos) => (centavos === null ? '' : formatarDinheiro(centavos)), 'custo'],
    estoque_minimo: ['Avisar quando chegar a', digitarQuantidade, 'minimo'], remocoes: ['Observações prontas', (notas) => notas.join(', ')],
    vendavel: ['Aparece na venda', simOuNao], ativo: ['Está ativo', simOuNao], tipo: ['Como é vendido', (tipo) => (tipo === 'composto' ? 'montado com ingredientes' : 'por unidade')],
    receita: ['Receita', (itens) => itens.map(({ ingrediente_id, quantidade }) => gastar(ingrediente_id, quantidade)).join(', ')],
    adicionais: ['Adicionais', (todos) => todos.map(({ nome, preco_centavos, ingrediente_id, quantidade }) => `${nome} por ${formatarDinheiro(preco_centavos)}${ingrediente_id === null ? '' : `, gasta ${gastar(ingrediente_id, quantidade ?? 0)}`}`).join('; ')],
  };
}
