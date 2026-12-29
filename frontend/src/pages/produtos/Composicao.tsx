import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { DadosDoProduto, Produto } from '../../api/produtos';
import { ligar, type Campos, type Erros } from '../../cadastro';
import { Button } from '../../components/Button';
import { ChoiceField } from '../../components/ChoiceField';
import { TextField } from '../../components/TextField';
import { conferirPreco, conferirQuantidade, formatarDinheiro, formatarQuantidade, lerDinheiro, lerQuantidade, semAcento } from '../../formato';

const CABEM = 40; // ingredients in a recipe and extras in a product: the limit of the API
const ACHADOS = 6; // how many of the products found are offered at once

type DadosDaComposicao = Pick<DadosDoProduto, 'tipo' | 'receita' | 'adicionais'>;
type AdicionalEscrito = { nome: string; preco: string; ingrediente_id: number | null; quantidade: string };
/** How the product is made and what can be added to it, as it is typed. The recipe stays here when the product is sold by the unit again, and is only not sent. */
export type FichaDeComposicao = Pick<DadosDoProduto, 'tipo'> & { receita: { ingrediente_id: number; quantidade: string }[]; adicionais: AdicionalEscrito[] };

export function escreverComposicao({ tipo, receita, adicionais }: DadosDaComposicao, produtos: readonly Produto[]): FichaDeComposicao {
  // "0,050" and not "0,05": it is read as the fifty grams that they are.
  const escrever = (numero: number, quantidade: number) => formatarQuantidade(quantidade, produtos.find(({ id }) => id === numero)?.unidade).split(' ')[0]!;
  return {
    tipo, receita: receita.map(({ ingrediente_id, quantidade }) => ({ ingrediente_id, quantidade: escrever(ingrediente_id, quantidade) })),
    adicionais: adicionais.map(({ nome, preco_centavos, ingrediente_id, quantidade }) => ({ nome, preco: formatarDinheiro(preco_centavos, false), ingrediente_id, quantidade: ingrediente_id === null ? '' : escrever(ingrediente_id, quantidade ?? 0) })),
  };
}

const conferirGasto = (quantidade: string) => conferirQuantidade(quantidade, 'Digite só o número, como 2 ou 0,050.');
const conferirAdicional = ({ nome, preco, ingrediente_id, quantidade }: AdicionalEscrito, anteriores: AdicionalEscrito[]): Erros<AdicionalEscrito> => ({
  nome: !nome.trim() ? 'Digite o nome.' : anteriores.some((outro) => outro.nome.trim().toLowerCase() === nome.trim().toLowerCase()) ? 'Este produto já tem um adicional com esse nome.' : undefined,
  preco: conferirPreco(preco, 'Digite o preço, como 5,00.'),
  quantidade: ingrediente_id === null ? undefined : conferirGasto(quantidade),
});
const conferirAdicionais = (adicionais: AdicionalEscrito[]) => adicionais.map((cada, qual) => conferirAdicional(cada, adicionais.slice(0, qual)));
const temErro = (erros: Erros<AdicionalEscrito>) => Object.values(erros).some(Boolean);

export function conferirComposicao({ tipo, receita, adicionais }: FichaDeComposicao) {
  const daReceita = tipo === 'composto' ? receita : [];
  const erros: Erros<FichaDeComposicao> = {
    receita: tipo === 'composto' && !receita.length ? 'Escolha pelo menos um ingrediente.' : daReceita.some(({ quantidade }) => conferirGasto(quantidade)) ? 'Falta uma quantidade.' : undefined, // each quantity and each extra writes its own sentences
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
  if (!/não é ingrediente de outro|Ingrediente não encontrado/.test(frase)) return undefined;
  if (tipo === 'unidade') return 'adicionais';
  return adicionais.some(({ ingrediente_id }) => ingrediente_id !== null) ? undefined : 'receita';
}

/** Finds a product by a piece of its name, with or without the accents. Each one found is a button, so the finger, the keyboard and the screen reader choose it in the same way. */
function EscolherIngrediente({ name, label, error, produtos, onEscolher }: { name: string; label: string; error?: string; produtos: readonly Produto[]; onEscolher: (id: number) => void }) {
  const [busca, setBusca] = useState('');
  const achados = semAcento(busca) ? produtos.filter(({ nome }) => semAcento(nome).includes(semAcento(busca))) : [];
  const contagem = achados.length ? `${achados.length} ${achados.length === 1 ? 'encontrado' : 'encontrados'}${achados.length > ACHADOS ? '. Digite mais para achar outro.' : ''}` : 'Nenhum produto por unidade com esse nome.';
  return (
    <div className="grid gap-sm">
      <TextField name={name} label={label} error={error} autoComplete="off" value={busca} onChange={(evento) => setBusca(evento.target.value)} />
      <p role="status" className="t-label text-text-muted empty:absolute">{semAcento(busca) && contagem}</p>
      <ul className="grid gap-sm empty:hidden">
        {achados.slice(0, ACHADOS).map(({ id, nome }) => <li key={id}><button type="button" onClick={() => { setBusca(''); onEscolher(id); }} className="min-h-touch w-full rounded-md border border-field-border bg-surface px-md py-sm text-left t-button active:bg-highlight">{nome}</button></li>)}
      </ul>
    </div>
  );
}

/** How much is spent of one ingredient, in its own unit, and the button that takes it out. */
function Gasto({ name, produto, value, error, onMudar, onTirar }: { name: string; produto?: Produto; value: string; error?: string; onMudar: (quantidade: string) => void; onTirar: () => void }) {
  const { nome, unidade } = produto ?? { nome: 'Produto que saiu da lista', unidade: 'un' };
  return (
    <div className="grid grid-cols-[1fr_auto] items-end gap-md">
      <TextField name={name} label={`${nome} (${unidade})`} inputMode="decimal" autoComplete="off" value={value} error={error} onChange={(evento) => onMudar(evento.target.value)} />
      <Button aria-label={`Tirar ${nome}`} onClick={onTirar}>Tirar</Button>
    </div>
  );
}

const BLOCO = 'grid min-w-0 gap-md rounded-md border border-border p-md';

/** How the product is made and what can be added to it. `id` is its own number: a product is not an ingredient of itself. */
export function Composicao({ id, produtos, valores: { tipo, receita, adicionais }, erros, mudar }: Campos<FichaDeComposicao> & { id: number | null; produtos: readonly Produto[] }) {
  const lugar = useRef<HTMLDivElement>(null);
  const simples = produtos.filter((cada) => cada.tipo === 'unidade' && cada.ativo && cada.id !== id);
  const achar = (numero: number) => produtos.find((cada) => cada.id === numero);
  // What had the focus may go away, so the focus goes to what comes next as soon as it is drawn.
  const trocar = (parte: Partial<FichaDeComposicao>, foco: string) => {
    flushSync(() => mudar(parte));
    lugar.current?.querySelector<HTMLElement>(`[name="${foco}"]`)?.focus();
  };
  const comItem = (numero: number, quantidade: string) => ({ receita: receita.map((item) => (item.ingrediente_id === numero ? { ...item, quantidade } : item)) });
  const comAdicional = (qual: number, parte: Partial<AdicionalEscrito>) => ({ adicionais: adicionais.map((cada, i) => (i === qual ? { ...cada, ...parte } : cada)) });
  const [daReceita, dosAdicionais] = [receita.map(({ quantidade }) => erros.receita && conferirGasto(quantidade)), erros.adicionais ? conferirAdicionais(adicionais) : []];
  // With nothing wrong in what is typed, the sentence came from the API, and it is about an ingredient.
  const daApi = dosAdicionais.some(temErro) ? undefined : erros.adicionais;
  return (
    <div ref={lugar} className="grid gap-lg wrap-anywhere">
      <ChoiceField label="Como é vendido?" options={[{ value: 'unidade', label: 'Por unidade' }, { value: 'composto', label: 'Montado com ingredientes' }]} value={tipo} onChange={(novo) => mudar({ tipo: novo })} error={erros.tipo} />
      {tipo === 'composto' && (
        <fieldset className={BLOCO}>
          <legend className="px-xs t-label">Receita de uma unidade</legend>
          {receita.map(({ ingrediente_id, quantidade }, qual) => (
            <Gasto key={ingrediente_id} name={`gasto-${ingrediente_id}`} produto={achar(ingrediente_id)} value={quantidade} error={daReceita[qual]} onMudar={(nova) => mudar(comItem(ingrediente_id, nova))}
              onTirar={() => trocar({ receita: receita.filter((item) => item.ingrediente_id !== ingrediente_id) }, 'procurar')} />
          ))}
          {receita.length >= CABEM ? <p>Cabem até {CABEM} ingredientes.</p> : (
            <EscolherIngrediente name="procurar" label="Procurar ingrediente" error={daReceita.some(Boolean) ? undefined : erros.receita} produtos={simples.filter((cada) => !receita.some(({ ingrediente_id }) => ingrediente_id === cada.id))}
              onEscolher={(numero) => trocar({ receita: [...receita, { ingrediente_id: numero, quantidade: '' }] }, `gasto-${numero}`)} />
          )}
        </fieldset>
      )}
      {adicionais.map((adicional, qual) => {
        const { ingrediente_id, quantidade } = adicional;
        const campos = { valores: adicional, erros: dosAdicionais[qual] ?? {}, mudar: (parte: Partial<AdicionalEscrito>) => mudar(comAdicional(qual, parte)) };
        return (
          <fieldset key={qual} className={BLOCO}>
            <legend className="px-xs t-label">Adicional {qual + 1}</legend>
            <TextField name={`nome-${qual}`} label="Nome" maxLength={60} {...ligar(campos, 'nome')} />
            <TextField label="Preço (R$)" inputMode="decimal" {...ligar(campos, 'preco')} />
            {ingrediente_id === null
              ? <EscolherIngrediente name={`procurar-${qual}`} label="Gasta estoque? Procure o ingrediente" produtos={simples} onEscolher={(numero) => trocar(comAdicional(qual, { ingrediente_id: numero }), `gasta-${qual}`)} />
              : <Gasto name={`gasta-${qual}`} produto={achar(ingrediente_id)} value={quantidade} error={campos.erros.quantidade ?? daApi} onMudar={(nova) => mudar(comAdicional(qual, { quantidade: nova }))}
                  onTirar={() => trocar(comAdicional(qual, { ingrediente_id: null, quantidade: '' }), `procurar-${qual}`)} />}
            <div><Button aria-label={`Tirar adicional ${qual + 1}`} onClick={() => trocar({ adicionais: adicionais.filter((_, i) => i !== qual) }, 'por-adicional')}>Tirar adicional</Button></div>
          </fieldset>
        );
      })}
      <div className="flex flex-wrap items-center gap-md">
        <Button name="por-adicional" disabled={adicionais.length >= CABEM} onClick={() => trocar({ adicionais: [...adicionais, { nome: '', preco: '', ingrediente_id: null, quantidade: '' }] }, `nome-${adicionais.length}`)}>Pôr adicional</Button>
        {adicionais.length >= CABEM ? <p>Cabem até {CABEM} adicionais.</p> : adicionais.length === 0 && <p className="text-text-muted">O que o cliente pode pedir a mais, como bacon extra.</p>}
      </div>
    </div>
  );
}
