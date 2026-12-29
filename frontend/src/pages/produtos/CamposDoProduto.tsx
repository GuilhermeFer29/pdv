import type { KeyboardEvent, MouseEvent } from 'react';
import type { Categoria, DadosDoProduto, Produto, Unidade } from '../../api/produtos';
import type { Erros } from '../../cadastro';
import { Button } from '../../components/Button';
import { ChoiceField } from '../../components/ChoiceField';
import { TextField } from '../../components/TextField';
import { digitarQuantidade, formatarDinheiro, formatarQuantidade, lerDinheiro, lerQuantidade } from '../../formato';
import { SimOuNao } from './CamposDaCategoria';

// The limits of the API.
const [MAIOR_VALOR, MAIOR_QUANTIDADE, MAIS_OBSERVACOES] = [99_999_999, 999_999_999, 20];
// "Sem categoria" is a choice, which is not the same as not having chosen yet (`null`).
export const SEM_CATEGORIA = 0;
const UNIDADES: { value: Unidade; label: string }[] = [{ value: 'un', label: 'un' }, { value: 'kg', label: 'kg' }, { value: 'g', label: 'g' }, { value: 'l', label: 'litro' }, { value: 'ml', label: 'ml' }];

/** The product as it is typed: money and quantities are the words of the person until they are saved. `observacao` is the one being written. */
export interface FichaDeProduto extends Pick<DadosDoProduto, 'nome' | 'unidade' | 'remocoes' | 'vendavel' | 'ativo'> { id: number | null; categoria: number | null; preco: string; custo: string; codigo: string; observacao: string; minimo: string }

export const FICHA_NOVA: FichaDeProduto = { id: null, nome: '', categoria: null, preco: '', custo: '', codigo: '', unidade: 'un', remocoes: [], observacao: '', vendavel: true, ativo: true, minimo: '' };
const CADASTRO_NOVO: Omit<DadosDoProduto, 'nome'> = { categoria_id: null, codigo_de_barras: null, preco_centavos: 0, custo_centavos: null, unidade: 'un', tipo: 'unidade', estoque_minimo: 0, vendavel: true, ativo: true, remocoes: [], receita: [], adicionais: [], ncm: null, cest: null, origem: null, csosn: null, cclasstrib: null };

export const abrirFicha = ({ id, nome, categoria_id, preco_centavos, custo_centavos, codigo_de_barras, unidade, remocoes, vendavel, ativo, estoque_minimo }: Produto): FichaDeProduto => ({
  id, nome, unidade, remocoes, vendavel, ativo, categoria: categoria_id ?? SEM_CATEGORIA, preco: formatarDinheiro(preco_centavos, false), custo: custo_centavos === null ? '' : formatarDinheiro(custo_centavos, false),
  codigo: codigo_de_barras ?? '', observacao: '', minimo: estoque_minimo ? digitarQuantidade(estoque_minimo) : '',
});

/** A product made of others has no stock of its own. One without a category is counted, as the API does. */
const avisaNoMinimo = ({ categoria }: FichaDeProduto, categorias: readonly Categoria[], original?: Produto) =>
  original?.tipo !== 'composto' && (categoria === SEM_CATEGORIA || categorias.some(({ id, controla_estoque }) => id === categoria && controla_estoque));

const juntarObservacao = ({ remocoes, observacao }: FichaDeProduto) => [...new Set([...remocoes, observacao.trim()])].filter(Boolean);

const conferirValor = (lido: number | null, frase: string) => (lido === null ? frase : lido > MAIOR_VALOR ? `O maior preço é ${formatarDinheiro(MAIOR_VALOR)}.` : undefined);

/** `original` is the product being changed: what is not in the window, such as its recipe, goes back to the API as it came. */
export function conferirProduto(ficha: FichaDeProduto, categorias: readonly Categoria[], original?: Produto) {
  const [nome, codigo, remocoes, comMinimo] = [ficha.nome.trim(), ficha.codigo.trim(), juntarObservacao(ficha), avisaNoMinimo(ficha, categorias, original)];
  const [preco, custo, minimo] = [lerDinheiro(ficha.preco), ficha.custo.trim() ? lerDinheiro(ficha.custo) : 0, ficha.minimo.trim() ? lerQuantidade(ficha.minimo) : 0];
  const erros: Erros<FichaDeProduto> = {
    nome: nome ? undefined : 'Digite o nome.',
    categoria: ficha.categoria === null ? 'Escolha a categoria.' : undefined,
    preco: conferirValor(preco, 'Digite o preço, como 22,00.'),
    custo: conferirValor(custo, 'Digite o custo, como 8,50, ou deixe vazio.'),
    codigo: !codigo || /^\d{4,14}$/.test(codigo) ? undefined : 'O código tem de 4 a 14 números. Confira ou deixe vazio.',
    observacao: remocoes.length > MAIS_OBSERVACOES ? `Cabem até ${MAIS_OBSERVACOES} observações. Tire alguma.` : undefined,
    minimo: !comMinimo ? undefined : minimo === null ? 'Digite só o número, como 6 ou 1,5.' : minimo > MAIOR_QUANTIDADE ? `A maior quantidade é ${digitarQuantidade(MAIOR_QUANTIDADE)}.` : undefined,
  };
  // What the API works out by itself is not sent back.
  const { id, controla_estoque, disponivel, situacao, ...cadastro } = original ?? ({ ...CADASTRO_NOVO } as Produto);
  const dados: DadosDoProduto = {
    ...cadastro, nome, remocoes, unidade: ficha.unidade, vendavel: ficha.vendavel, ativo: ficha.ativo, categoria_id: ficha.categoria || null, preco_centavos: preco ?? 0,
    custo_centavos: ficha.custo.trim() ? custo : null, codigo_de_barras: codigo || null, estoque_minimo: comMinimo ? minimo ?? 0 : cadastro.estoque_minimo,
  };
  return { erros, dados };
}

/** The recipe and the extras in words. They are changed in another screen. */
function Composicao({ produto: { receita, adicionais }, produtos }: { produto: Produto; produtos: readonly Produto[] }) {
  if (!receita.length && !adicionais.length) return null;
  const gasto = receita.map(({ ingrediente_id, quantidade }) => {
    const ingrediente = produtos.find(({ id }) => id === ingrediente_id);
    return `${formatarQuantidade(quantidade, ingrediente?.unidade)} de ${ingrediente?.nome ?? 'um produto que saiu da lista'}`;
  });
  return (
    <div className="grid gap-sm rounded-md bg-background p-md wrap-anywhere">
      {gasto.length > 0 && <p>Receita: {gasto.join(', ')}.</p>}
      {adicionais.length > 0 && <p>Adicionais: {adicionais.map(({ nome, preco_centavos }) => `${nome} (${formatarDinheiro(preco_centavos)})`).join(', ')}.</p>}
      <p className="t-label text-text-muted">Esta janela não muda a receita nem os adicionais.</p>
    </div>
  );
}

type Props = { valores: FichaDeProduto; erros: Erros<FichaDeProduto>; mudar: (parte: Partial<FichaDeProduto>) => void; categorias: readonly Categoria[]; produtos: readonly Produto[] };

export function CamposDoProduto({ valores, erros, mudar, categorias, produtos }: Props) {
  const original = produtos.find(({ id }) => id === valores.id);
  const texto = (campo: 'nome' | 'preco' | 'custo' | 'codigo' | 'observacao' | 'minimo') => ({ value: valores[campo], error: erros[campo], autoComplete: 'off', onChange: (evento: { target: { value: string } }) => mudar({ [campo]: evento.target.value }) });
  const semSalvar = (evento: KeyboardEvent, fazer?: () => void) => {
    if (evento.key !== 'Enter') return;
    evento.preventDefault();
    fazer?.();
  };
  const porObservacao = () => mudar({ remocoes: juntarObservacao(valores), observacao: '' });
  // The button goes away with its note, so the focus goes to the field.
  const tirarObservacao = (evento: MouseEvent<HTMLButtonElement>, nota: string) => {
    evento.currentTarget.form?.querySelector<HTMLInputElement>('[name="observacao"]')?.focus();
    mudar({ remocoes: valores.remocoes.filter((outra) => outra !== nota) });
  };
  return (
    <>
      <TextField label="Nome" maxLength={120} {...texto('nome')} />
      <ChoiceField label="Categoria" options={[...categorias.map(({ id, nome }) => ({ value: id, label: nome })), { value: SEM_CATEGORIA, label: 'Sem categoria' }]} value={valores.categoria} onChange={(categoria) => mudar({ categoria })} error={erros.categoria} />
      <div className="grid grid-cols-2 items-start gap-md">
        <TextField label="Preço (R$)" inputMode="decimal" {...texto('preco')} />
        <TextField label="Preço de custo (R$)" inputMode="decimal" {...texto('custo')} />
      </div>
      {/* The reader types the numbers and presses Enter, which here does not save. */}
      <TextField label="Código de barras" inputMode="numeric" onKeyDown={(evento) => semSalvar(evento)} {...texto('codigo')} />
      <ChoiceField label="Unidade" options={UNIDADES} value={valores.unidade} onChange={(unidade) => mudar({ unidade })} />
      {avisaNoMinimo(valores, categorias, original) && <TextField label={`Avisar quando chegar a (${valores.unidade})`} inputMode="decimal" {...texto('minimo')} />}
      <div className="grid gap-sm">
        <p className="t-label">Observações prontas, como “sem cebola”</p>
        {valores.remocoes.length > 0 && (
          <ul className="grid gap-sm">
            {valores.remocoes.map((nota) => <li key={nota} className="flex items-center justify-between gap-md"><span className="min-w-0 wrap-anywhere">{nota}</span><Button aria-label={`Tirar ${nota}`} onClick={(evento) => tirarObservacao(evento, nota)}>Tirar</Button></li>)}
          </ul>
        )}
        <TextField label="Nova observação" name="observacao" maxLength={40} onKeyDown={(evento) => semSalvar(evento, porObservacao)} {...texto('observacao')} />
        <div><Button onClick={porObservacao}>Pôr observação</Button></div>
      </div>
      <SimOuNao label="Aparece na venda?" value={valores.vendavel} nao="Não, é ingrediente" onChange={(vendavel) => mudar({ vendavel })} />
      <SimOuNao label="Está ativo?" value={valores.ativo} nao="Não, fora da venda" onChange={(ativo) => mudar({ ativo })} />
      {original && <Composicao produto={original} produtos={produtos} />}
    </>
  );
}
