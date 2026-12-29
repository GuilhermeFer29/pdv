import { useCallback, useEffect, useRef, useState } from 'react';
import { ErroDaApi } from './api/cliente';
import type { Categoria } from './api/produtos';
import { useRascunho } from './rascunho';

/** Gives the focus to the title of the screen: when it opens, and when what had the focus goes away. */
export const focarTitulo = (como?: FocusOptions) => document.querySelector<HTMLElement>('main h1')?.focus(como);

/** A call that failed. Anything else is a mistake of the code, and is not hidden. */
export function lerFalha(falha: unknown): ErroDaApi {
  if (falha instanceof ErroDaApi) return falha;
  throw falha;
}

/**
 * The path of a screen of records: it fetches when it opens, says that it is loading or what went wrong, tries again and tells what was done. `pagina` goes whole to the Page.
 * `buscar` comes from outside the component: a new function at each drawing would fetch without end.
 * An old list is never there to be touched, because saving an old record undoes what was saved after it: `atualizar` keeps it only for whoever covers it with a window until the end, `recarregar` takes it away at once, and a failure takes its place.
 */
export function useCadastro<Dados>(buscar: () => Promise<Dados>) {
  const [{ dados, falha }, setBusca] = useState<{ dados?: Dados; falha?: string }>({});
  const [aviso, avisar] = useState<string | null>(null);
  const ultima = useRef(0);
  const atualizar = useCallback(async () => {
    const esta = (ultima.current += 1);
    const busca = await buscar().then((novos) => ({ dados: novos }), (causa) => ({ falha: lerFalha(causa).message }));
    // An answer that arrives after a newer call went out is old.
    if (esta === ultima.current) setBusca(busca);
  }, [buscar]);
  useEffect(() => { void atualizar(); }, [atualizar]);
  const recarregar = () => { setBusca({}); focarTitulo(); void atualizar(); };
  const notice = { tone: 'success' as const, message: aviso, onClose: () => { avisar(null); focarTitulo(); } };
  return { dados, atualizar, recarregar, avisar, pagina: { loading: !dados && !falha, failure: falha ? { message: falha, onRetry: recarregar } : undefined, notice } };
}

const SEM_CATEGORIA = { id: null, nome: 'Sem categoria', controla_estoque: true }; // as the API does

/** A list in sections, one for each category in the order of the store, and the category that filters it. What has no category goes to a section at the end. A category that leaves the list takes its filter with it. */
export function usePorCategoria<Item extends { categoria_id: number | null }>(categorias: readonly Categoria[], itens: readonly Item[]) {
  const [filtro, filtrar] = useState<number | null>(null);
  const escolhida = categorias.find(({ id }) => id === filtro)?.id ?? null;
  const secaoDe = ({ categoria_id }: Item) => categorias.find(({ id }) => id === categoria_id)?.id ?? null;
  const todas = [...categorias, SEM_CATEGORIA].map((secao) => ({ ...secao, itens: itens.filter((item) => secaoDe(item) === secao.id) }));
  return { escolhida, filtrar, secoes: todas.filter(({ id, itens: dela }) => (escolhida === null ? id !== null || dela.length > 0 : id === escolhida)) };
}

type Registros = readonly { id: number; nome: string }[];
export type Erros<Valores> = Partial<Record<keyof Valores, string>>;
export type Campos<Valores> = { valores: Valores; erros: Erros<Valores>; mudar: (parte: Partial<Valores>) => void };
/** What a TextField needs to write one field of a record. With "off" the browser does not keep what was typed to offer it later. */
export const ligar = <Valores>({ valores, erros, mudar }: Campos<Valores>, campo: keyof Valores & string) => ({
  value: String(valores[campo]), error: erros[campo], autoComplete: 'off', onChange: (evento: { target: { value: string } }) => mudar({ [campo]: evento.target.value } as Partial<Valores>),
});
/** `conferir` says what is wrong in each field and what goes to the API, which only counts when nothing is wrong. `lista` is what the screen shows, and `listar` asks the API for it: it receives what was sent when the answer was lost, and what goes now. `contar` writes the notice of what was saved. `unico` is the field that two records never share: when the API refuses it (409), the sentence goes below it. `acharCampo` says which field any other refusal is about, if it is about one.
 * `duvidar` is for what must not be sent twice: what the window says when the answer was lost, in place of saying that it was not saved, and when it is closed after that.
 * `reler` reads the record again right before saving, as the window writes it: it receives what was read before and everything that was sent without an answer. And `comparados` are the fields that the person reads about when someone else changed it meanwhile.
 * `rascunho` is the name of the window among the ones that come back filled after a session that ended, and `segredo`, the field that comes back empty. */
type Regras<Valores, Dados> = {
  conferir: (valores: Valores) => { erros: Erros<Valores>; dados: Dados };
  salvar: (dados: Dados, id: number | null) => Promise<unknown>;
  lista: Registros;
  listar: (enviados: Dados, agora: Dados) => Promise<Registros>;
  contar: (nome: string, novo: boolean, dados: Dados) => string;
  unico?: keyof Valores & keyof Dados;
  acharCampo?: (frase: string, valores: Valores) => keyof Valores | undefined;
  duvidar?: (dados: Dados) => string | undefined;
  reler?: (antes: Valores, enviados: readonly Dados[]) => Promise<Valores>;
  comparados?: Comparados<Valores, Dados>;
  rascunho?: string;
  segredo?: keyof Valores;
};
/** The name of each field of the API, how a person reads it and, when it is another, its name in the window. */
export type Comparados<Valores, Dados> = { [Campo in keyof Dados]?: [nome: string, escrever: (valor: Dados[Campo]) => string, naFicha?: keyof Valores] };
/** The record as someone else left it, what changed in words and the fields where it changed. */
type Conflito<Valores> = { deAgora: Valores; frases: string[]; campos: (keyof Valores)[] };
type Estado<Valores> = { inicio: Valores | null; valores: Valores | null; tentativas: number; enviando: boolean; erro: string | null; repetido: { campo: keyof Valores; valor: unknown } | null; duvida: string | null; conflito: Conflito<Valores> | null; velha: boolean };
const FECHADA = { inicio: null, valores: null, tentativas: 0, enviando: false, erro: null, repetido: null, duvida: null, conflito: null, velha: false };
const SEM_SESSAO = 'A sua sessão terminou antes de salvar. Confira e salve de novo.';
const iguais = (um: unknown, outro: unknown) => JSON.stringify(um) === JSON.stringify(outro);

/**
 * The path of a window that saves a record: what is typed, what is wrong, sending it once and what came of it. `janela` goes whole to the FormDialog.
 * After saving, it stays as it is, sending, until the new list arrives or fails.
 * When the answer is lost, nobody knows whether it was saved. So before creating it again it looks for a record with that name that was not on the screen: if there is one, it is changed, and nothing is registered twice.
 * A record that someone else changed after the window opened is not written over in silence: the window says what changed and asks. Between that look and the saving there is still an instant that only the API could close.
 */
export function useFicha<Valores extends { id: number | null; original?: unknown }, Dados extends { nome: string }>({ dados: daTela, atualizar, recarregar, avisar }: Pick<ReturnType<typeof useCadastro>, 'dados' | 'atualizar' | 'recarregar' | 'avisar'>, { conferir, salvar, lista, listar, contar, unico, acharCampo, duvidar, reler, comparados = {}, rascunho, segredo }: Regras<Valores, Dados>) {
  const [{ inicio, valores, tentativas, enviando, erro, repetido, duvida, conflito, velha }, setEstado] = useState<Estado<Valores>>(FECHADA);
  const juntar = (parte: Partial<Estado<Valores>>) => setEstado((antes) => ({ ...antes, ...parte }));
  const perdida = useRef<{ dados: Dados; id: number | null; todos: Dados[] } | null>(null); // `todos` is everything that was sent without an answer
  const salva = useRef(false);
  useRascunho(rascunho, () => (valores && !salva.current ? { inicio, duvida, valores: segredo ? { ...valores, [segredo]: '' } : valores, perdida: segredo ? null : perdida.current } : null), ({ perdida: daquela, ...volta }) => {
    perdida.current = daquela;
    setEstado({ ...FECHADA, ...volta, erro: volta.duvida ?? `${SEM_SESSAO}${segredo ? ' A senha não fica guardada: digite de novo.' : ''}` });
  }, daTela !== undefined);
  const conferida = valores && conferir(valores);
  // `repetido` is the field, and what was in it, when the API refused it. The sentence leaves when the person changes that field.
  const noCampo = repetido && valores?.[repetido.campo] === repetido.valor ? { [repetido.campo]: erro } : {};

  const abrir = (iniciais: Valores) => {
    perdida.current = null;
    salva.current = false;
    avisar(null);
    setEstado({ ...FECHADA, inicio: iniciais, valores: iniciais });
  };
  const fechar = () => {
    setEstado(FECHADA);
    if (perdida.current || repetido || velha) recarregar();
    perdida.current = null; // it may have a password
  };
  /** The number of the record that a lost answer may have left in the API. */
  const procurarPerdida = async () => {
    if (!perdida.current || !conferida) return null;
    const { dados, id } = perdida.current;
    const achado = id ?? (await listar(dados, conferida.dados)).find((item) => item.nome === dados.nome && !lista.some((daTela) => daTela.id === item.id))?.id ?? null;
    perdida.current = achado === null ? null : { ...perdida.current, id: achado };
    return achado;
  };
  /** What someone else changed since the window read it, but for what is equal to what is being saved or to what this window sent and had no answer. */
  const comparar = (antes: Valores, deAgora: Valores, meus: Dados): Conflito<Valores> => {
    const [lidos, novos] = [conferir(antes).dados, conferir(deAgora).dados];
    const mudados = (Object.keys(comparados) as (keyof Dados)[]).filter((campo) => ![lidos, meus, ...(perdida.current?.todos ?? [])].some((outros) => iguais(outros[campo], novos[campo])));
    const frases = mudados.map((campo) => {
      const [nome, escrever] = comparados[campo]!;
      const [era, agora, meu] = [lidos, novos, meus].map((deles) => escrever(deles[campo]) || 'vazio');
      return `${nome}: era ${era}, agora ${agora}${iguais(lidos[campo], meus[campo]) ? '' : `, e o seu é ${meu}`}`;
    });
    return { deAgora, frases, campos: mudados.map((campo) => comparados[campo]![2] ?? (campo as unknown as keyof Valores)) };
  };
  /** `antes` is the record that the window is about to write over, as far as the person knows. */
  const enviar = async (antes = inicio) => {
    if (!antes || !valores || enviando) return;
    const { erros, dados } = conferir(valores);
    const errada = Object.values(erros).some(Boolean);
    juntar({ inicio: antes, conflito: null, tentativas: tentativas + 1, enviando: !errada, erro: null, repetido: null });
    if (errada) return;
    try {
      const deAgora = reler && valores.id !== null ? await reler(antes, perdida.current?.todos ?? []) : null;
      const mudado = deAgora && comparar(antes, deAgora, dados);
      if (mudado?.frases.length) return juntar({ enviando: false, conflito: mudado, velha: true });
      // What the window does not show goes back as it is now.
      await salvar(deAgora ? conferir({ ...valores, original: deAgora.original }).dados : dados, valores.id ?? (await procurarPerdida()));
      salva.current = true;
      await atualizar();
      perdida.current = null;
      setEstado(FECHADA);
      avisar(contar(dados.nome, valores.id === null, dados));
    } catch (causa) {
      const { status, message } = lerFalha(causa);
      const recusada = status >= 400 && status < 500;
      if (!recusada) perdida.current = { id: valores.id, dados, ...perdida.current, todos: [...(perdida.current?.todos ?? []), dados] };
      // One more attempt takes the focus to the field that the API refused.
      const campo = status === 409 ? unico : recusada ? acharCampo?.(message, valores) : undefined;
      if (campo) juntar({ enviando: false, erro: message, repetido: { campo, valor: valores[campo] }, tentativas: tentativas + 2 });
      // The doubt stays until the window closes: a later attempt says nothing about the one that may have been saved.
      else juntar({ enviando: false, erro: recusada ? message : duvidar?.(dados) ?? `Não foi salvo. ${message}`, duvida: (!recusada && duvidar?.(dados)) || duvida });
    }
  };
  /** What to do with what someone else changed: it takes its place in the window, with the rest of what was typed, or what is in the window is saved over it. */
  const resolver = (ficar: boolean) => () => {
    if (!conflito || !valores) return;
    const { deAgora, campos } = conflito;
    if (ficar) juntar({ inicio: deAgora, conflito: null, tentativas: 0, valores: { ...valores, original: deAgora.original, ...Object.fromEntries(campos.map((campo) => [campo, deAgora[campo]])) } });
    else void enviar(deAgora);
  };

  return {
    valores,
    erros: { ...(tentativas > 0 && conferida?.erros), ...noCampo } as Erros<Valores>,
    abrir,
    mudar: (parte: Partial<Valores>) => setEstado((antes) => ({ ...antes, valores: antes.valores && { ...antes.valores, ...parte } })),
    janela: { open: valores !== null, changed: !iguais(inicio, valores), attempts: tentativas, sending: enviando, error: repetido ? null : erro, doubt: duvida, onSave: () => void enviar(), onClose: fechar, conflict: conflito && { changes: conflito.frases, onTake: resolver(true), onKeep: resolver(false) } },
  };
}
