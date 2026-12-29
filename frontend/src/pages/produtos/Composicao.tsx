import { useRef } from 'react';
import { flushSync } from 'react-dom';
import type { DadosDoProduto, Produto } from '../../api/produtos';
import { ligar, type Campos, type Erros } from '../../cadastro';
import { Button } from '../../components/Button';
import { ChoiceField } from '../../components/ChoiceField';
import { TextField } from '../../components/TextField';
import { conferirQuantidade, conferirValor, formatarDinheiro, formatarQuantidade, lerDinheiro, lerQuantidade, semAcento } from '../../formato';

const CABEM = 40; // ingredients in a recipe and extras in a product: the limit of the API
const ACHADOS = 6; // how many of the products found are offered at once

type DadosDaComposicao = Pick<DadosDoProduto, 'tipo' | 'receita' | 'adicionais'>;
type Campo = { name: string; label: string; campo: ReturnType<typeof ligar> };
type AdicionalEscrito = { nome: string; preco: string; ingrediente_id: number | null; busca: string; quantidade: string };
/** How the product is made and what can be added to it, as it is typed. `busca` is what is being looked for and was not chosen yet. The recipe stays here when the product is sold by the unit again, and is only not sent. */
export type FichaDeComposicao = Pick<DadosDoProduto, 'tipo'> & { receita: { ingrediente_id: number; quantidade: string }[]; busca: string; adicionais: AdicionalEscrito[] };

const escrever = (quantidade: number) => formatarQuantidade(quantidade).split(' ')[0]!; // "1" or "0,050", and not "0,05": in kilos it is read as the fifty grams that they are
export const escreverComposicao = ({ tipo, receita, adicionais }: DadosDaComposicao): FichaDeComposicao => ({
  tipo, busca: '', receita: receita.map(({ ingrediente_id, quantidade }) => ({ ingrediente_id, quantidade: escrever(quantidade) })),
  adicionais: adicionais.map(({ nome, preco_centavos, ingrediente_id, quantidade }) => ({ nome, preco: formatarDinheiro(preco_centavos, false), ingrediente_id, busca: '', quantidade: quantidade === null ? '' : escrever(quantidade) })),
});

const conferirGasto = (quantidade: string) => conferirQuantidade(quantidade, 'Digite só o número, como 2 ou 0,050.');
const conferirBusca = (busca: string) => (busca.trim() ? 'Toque no ingrediente achado ou apague a busca.' : undefined); // it would be lost without a word
const conferirAdicionais = (adicionais: AdicionalEscrito[]) => adicionais.map(({ nome, preco, ingrediente_id, busca, quantidade }, qual): Erros<AdicionalEscrito> => ({
  nome: !nome.trim() ? 'Digite o nome.' : adicionais.slice(0, qual).some((outro) => outro.nome.trim().toLowerCase() === nome.trim().toLowerCase()) ? 'Este produto já tem um adicional com esse nome.' : undefined,
  preco: conferirValor(lerDinheiro(preco), 'Digite o preço, como 5,00.'),
  busca: conferirBusca(busca),
  quantidade: ingrediente_id === null ? undefined : conferirGasto(quantidade),
}));
const temErro = (erros: Erros<AdicionalEscrito>) => Object.values(erros).some(Boolean);

export function conferirComposicao({ tipo, receita, busca, adicionais }: FichaDeComposicao) {
  const daReceita = tipo === 'composto' ? receita : [];
  const erros: Erros<FichaDeComposicao> = {
    receita: tipo === 'composto' && !receita.length ? 'Escolha pelo menos um ingrediente.' : daReceita.some(({ quantidade }) => conferirGasto(quantidade)) ? 'Falta uma quantidade.' : undefined, // each quantity and each extra writes its own sentences
    busca: tipo === 'composto' ? conferirBusca(busca) : undefined,
    adicionais: conferirAdicionais(adicionais).some(temErro) ? 'Falta algo num adicional.' : undefined,
  };
  const dados: DadosDaComposicao = {
    tipo, receita: daReceita.map(({ ingrediente_id, quantidade }) => ({ ingrediente_id, quantidade: lerQuantidade(quantidade) ?? 0 })),
    adicionais: adicionais.map(({ nome, preco, ingrediente_id, quantidade }) => ({ nome: nome.trim(), preco_centavos: lerDinheiro(preco) ?? 0, ingrediente_id, quantidade: ingrediente_id === null ? null : lerQuantidade(quantidade) ?? 0 })),
  };
  return { erros, dados };
}

/** The field that a refusal of the API is about, by its sentence. When it can be about two, or about none, the sentence goes above the save button. */
export function acharCampo(frase: string, { tipo, adicionais }: FichaDeComposicao, original?: Produto): 'tipo' | 'unidade' | 'receita' | 'adicionais' | undefined {
  if (/virar? composto/.test(frase)) return tipo === original?.tipo ? 'unidade' : 'tipo';
  if (!/não é ingrediente de outro/.test(frase)) return undefined;
  if (tipo === 'unidade') return 'adicionais';
  return adicionais.some(({ ingrediente_id }) => ingrediente_id !== null) ? undefined : 'receita';
}

/** Finds a product by a piece of its name, with or without the accents: the exact name comes first, then what begins with it. Each one found is a button, so the finger, the keyboard and the screen reader choose it in the same way. */
function EscolherIngrediente({ name, label, campo, produtos, onEscolher }: Campo & { produtos: readonly Produto[]; onEscolher: (id: number) => void }) {
  const busca = semAcento(campo.value);
  const distancia = ({ nome }: Produto) => Number(semAcento(nome) !== busca) + Number(!semAcento(nome).startsWith(busca));
  const achados = produtos.filter(({ nome }) => busca && semAcento(nome).includes(busca)).sort((um, outro) => distancia(um) - distancia(outro));
  const contagem = achados.length ? `${achados.length} ${achados.length === 1 ? 'encontrado' : 'encontrados'}${achados.length > ACHADOS ? '. Digite mais para achar outro.' : ''}` : 'Nenhum produto por unidade com esse nome.';
  return (
    <div className="grid gap-sm">
      <TextField name={name} label={label} {...campo} />
      <p role="status" className="t-label text-text-muted empty:absolute">{busca && contagem}</p>
      <ul className="grid gap-sm empty:hidden">
        {achados.slice(0, ACHADOS).map(({ id, nome }) => <li key={id}><button type="button" onClick={() => onEscolher(id)} className="min-h-touch w-full rounded-md border border-field-border bg-surface px-md py-sm text-left t-button active:bg-highlight">{nome}</button></li>)}
      </ul>
    </div>
  );
}

/** How much is spent of one ingredient, in its own unit, and the button that takes it out. */
function Gasto({ name, produto, campo, onTirar }: Omit<Campo, 'label'> & { produto?: Produto; onTirar: () => void }) {
  const { nome, unidade } = produto ?? { nome: 'Produto que saiu da lista', unidade: 'un' };
  return (
    <div className="grid grid-cols-[1fr_auto] items-end gap-md">
      <TextField name={name} label={`${nome} (${unidade})`} inputMode="decimal" {...campo} />
      <Button aria-label={`Tirar ${nome}`} onClick={onTirar}>Tirar</Button>
    </div>
  );
}

const trocarUm = <Item,>(lista: Item[], qual: number, parte: Partial<Item>) => lista.map((cada, i) => (i === qual ? { ...cada, ...parte } : cada));
const BLOCO = 'grid min-w-0 gap-md rounded-md border border-border p-md';

/** How the product is made and what can be added to it. `id` is its own number: a product is not an ingredient of itself. */
export function Composicao({ id, produtos, ...ficha }: Campos<FichaDeComposicao> & { id: number | null; produtos: readonly Produto[] }) {
  const { valores: { tipo, receita, adicionais }, erros, mudar } = ficha;
  const lugar = useRef<HTMLDivElement>(null);
  const simples = produtos.filter((cada) => cada.tipo === 'unidade' && cada.ativo && cada.id !== id);
  const achar = (numero: number) => produtos.find((cada) => cada.id === numero);
  // What had the focus may go away, so the focus goes to what comes next as soon as it is drawn.
  const trocar = (parte: Partial<FichaDeComposicao>, foco: string) => {
    flushSync(() => mudar(parte));
    lugar.current?.querySelector<HTMLElement>(`[name="${foco}"]`)?.focus();
  };
  const [daReceita, dosAdicionais] = [receita.map(({ quantidade }) => erros.receita && conferirGasto(quantidade)), erros.adicionais ? conferirAdicionais(adicionais) : []];
  const daApi = dosAdicionais.some(temErro) ? undefined : erros.adicionais; // with nothing wrong in what is typed, the sentence came from the API, and it is about an ingredient
  return (
    <div ref={lugar} className="grid gap-lg wrap-anywhere">
      <ChoiceField label="Como é vendido?" options={[{ value: 'unidade', label: 'Por unidade' }, { value: 'composto', label: 'Montado com ingredientes' }]} value={tipo} onChange={(novo) => mudar({ tipo: novo })} error={erros.tipo} />
      {tipo === 'composto' && (
        <fieldset className={BLOCO}>
          <legend className="px-xs t-label">Receita de uma unidade</legend>
          {receita.map((item, qual) => (
            <Gasto key={item.ingrediente_id} name={`gasto-${item.ingrediente_id}`} produto={achar(item.ingrediente_id)} onTirar={() => trocar({ receita: receita.filter((outro) => outro !== item) }, 'procurar')}
              campo={ligar({ valores: item, erros: { quantidade: daReceita[qual] }, mudar: (parte) => mudar({ receita: trocarUm(receita, qual, parte) }) }, 'quantidade')} />
          ))}
          {receita.length >= CABEM ? <p>Cabem até {CABEM} ingredientes.</p> : (
            <EscolherIngrediente name="procurar" label="Procurar ingrediente" campo={{ ...ligar(ficha, 'busca'), error: erros.busca ?? (daReceita.some(Boolean) ? undefined : erros.receita) }} produtos={simples.filter((cada) => !receita.some(({ ingrediente_id }) => ingrediente_id === cada.id))}
              onEscolher={(numero) => trocar({ receita: [...receita, { ingrediente_id: numero, quantidade: '' }], busca: '' }, `gasto-${numero}`)} />
          )}
        </fieldset>
      )}
      {adicionais.map((adicional, qual) => {
        const { ingrediente_id } = adicional;
        const com = (parte: Partial<AdicionalEscrito>) => ({ adicionais: trocarUm(adicionais, qual, parte) });
        const campos = { valores: adicional, erros: { ...dosAdicionais[qual], ...(daApi && { quantidade: daApi }) }, mudar: (parte: Partial<AdicionalEscrito>) => mudar(com(parte)) };
        return (
          <fieldset key={qual} className={BLOCO}>
            <legend className="px-xs t-label">Adicional {qual + 1}</legend>
            <TextField name={`nome-${qual}`} label="Nome" maxLength={60} {...ligar(campos, 'nome')} />
            <TextField label="Preço (R$)" inputMode="decimal" {...ligar(campos, 'preco')} />
            {ingrediente_id === null
              ? <EscolherIngrediente name={`procurar-${qual}`} label="Gasta estoque? Procure o ingrediente" campo={ligar(campos, 'busca')} produtos={simples} onEscolher={(numero) => trocar(com({ ingrediente_id: numero, busca: '' }), `gasta-${qual}`)} />
              : <Gasto name={`gasta-${qual}`} produto={achar(ingrediente_id)} campo={ligar(campos, 'quantidade')} onTirar={() => trocar(com({ ingrediente_id: null, quantidade: '' }), `procurar-${qual}`)} />}
            <div><Button aria-label={`Tirar adicional ${qual + 1}`} onClick={() => trocar({ adicionais: adicionais.filter((_, i) => i !== qual) }, 'por-adicional')}>Tirar adicional</Button></div>
          </fieldset>
        );
      })}
      <div className="flex flex-wrap items-center gap-md">
        <Button name="por-adicional" disabled={adicionais.length >= CABEM} onClick={() => trocar({ adicionais: [...adicionais, { nome: '', preco: '', ingrediente_id: null, busca: '', quantidade: '' }] }, `nome-${adicionais.length}`)}>Pôr adicional</Button>
        {adicionais.length >= CABEM ? <p>Cabem até {CABEM} adicionais.</p> : adicionais.length === 0 && <p className="text-text-muted">O que o cliente pode pedir a mais, como bacon extra.</p>}
      </div>
    </div>
  );
}
