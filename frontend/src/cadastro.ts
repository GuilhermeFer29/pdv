import { useCallback, useEffect, useRef, useState } from 'react';
import { ErroDaApi } from './api/cliente';
import type { Categoria } from './api/produtos';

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
 * `duvidar` is for what must not be sent twice: what the window says when the answer was lost, in place of saying that it was not saved, and when it is closed after that. */
type Regras<Valores, Dados> = {
  conferir: (valores: Valores) => { erros: Erros<Valores>; dados: Dados };
  salvar: (dados: Dados, id: number | null) => Promise<unknown>;
  lista: Registros;
  listar: (enviados: Dados, agora: Dados) => Promise<Registros>;
  contar: (nome: string, novo: boolean, dados: Dados) => string;
  unico?: keyof Valores & keyof Dados;
  acharCampo?: (frase: string, valores: Valores) => keyof Valores | undefined;
  duvidar?: (dados: Dados) => string | undefined;
};
type Estado<Valores> = { inicio: Valores | null; valores: Valores | null; tentativas: number; enviando: boolean; erro: string | null; repetido: { campo: keyof Valores; valor: unknown } | null; duvida: string | null };
const FECHADA = { inicio: null, valores: null, tentativas: 0, enviando: false, erro: null, repetido: null, duvida: null };

/**
 * The path of a window that saves a record: what is typed, what is wrong, sending it once and what came of it. `janela` goes whole to the FormDialog.
 * After saving, it stays as it is, sending, until the new list arrives or fails.
 * When the answer is lost, nobody knows whether it was saved. So before creating it again it looks for a record with that name that was not on the screen: if there is one, it is changed, and nothing is registered twice.
 */
export function useFicha<Valores extends { id: number | null }, Dados extends { nome: string }>({ atualizar, recarregar, avisar }: Pick<ReturnType<typeof useCadastro>, 'atualizar' | 'recarregar' | 'avisar'>, { conferir, salvar, lista, listar, contar, unico, acharCampo, duvidar }: Regras<Valores, Dados>) {
  const [{ inicio, valores, tentativas, enviando, erro, repetido, duvida }, setEstado] = useState<Estado<Valores>>(FECHADA);
  const juntar = (parte: Partial<Estado<Valores>>) => setEstado((antes) => ({ ...antes, ...parte }));
  const perdida = useRef<{ dados: Dados; id: number | null } | null>(null);
  const conferida = valores && conferir(valores);
  // `repetido` is the field, and what was in it, when the API refused it. The sentence leaves when the person changes that field.
  const noCampo = repetido && valores?.[repetido.campo] === repetido.valor ? { [repetido.campo]: erro } : {};

  const abrir = (iniciais: Valores) => {
    perdida.current = null;
    avisar(null);
    setEstado({ ...FECHADA, inicio: iniciais, valores: iniciais });
  };
  const fechar = () => {
    setEstado(FECHADA);
    if (perdida.current || repetido) recarregar();
  };
  /** The number of the record that a lost answer may have left in the API. */
  const procurarPerdida = async () => {
    if (!perdida.current || !conferida) return null;
    const { dados, id } = perdida.current;
    const achado = id ?? (await listar(dados, conferida.dados)).find((item) => item.nome === dados.nome && !lista.some((daTela) => daTela.id === item.id))?.id ?? null;
    perdida.current = achado === null ? null : { dados, id: achado };
    return achado;
  };
  const enviar = async () => {
    if (!valores || !conferida || enviando) return;
    const { erros, dados } = conferida;
    const errada = Object.values(erros).some(Boolean);
    juntar({ tentativas: tentativas + 1, enviando: !errada, erro: null, repetido: null });
    if (errada) return;
    try {
      await salvar(dados, valores.id ?? (await procurarPerdida()));
      await atualizar();
      setEstado(FECHADA);
      avisar(contar(dados.nome, valores.id === null, dados));
    } catch (causa) {
      const { status, message } = lerFalha(causa);
      const recusada = status >= 400 && status < 500;
      if (!recusada) perdida.current ??= { dados, id: valores.id };
      // One more attempt takes the focus to the field that the API refused.
      const campo = status === 409 ? unico : recusada ? acharCampo?.(message, valores) : undefined;
      if (campo) juntar({ enviando: false, erro: message, repetido: { campo, valor: valores[campo] }, tentativas: tentativas + 2 });
      // The doubt stays until the window closes: a later attempt says nothing about the one that may have been saved.
      else juntar({ enviando: false, erro: recusada ? message : duvidar?.(dados) ?? `Não foi salvo. ${message}`, duvida: (!recusada && duvidar?.(dados)) || duvida });
    }
  };

  return {
    valores,
    erros: { ...(tentativas > 0 && conferida?.erros), ...noCampo } as Erros<Valores>,
    abrir,
    mudar: (parte: Partial<Valores>) => setEstado((antes) => ({ ...antes, valores: antes.valores && { ...antes.valores, ...parte } })),
    janela: { open: valores !== null, changed: JSON.stringify(inicio) !== JSON.stringify(valores), attempts: tentativas, sending: enviando, error: repetido ? null : erro, doubt: duvida, onSave: enviar, onClose: fechar },
  };
}
