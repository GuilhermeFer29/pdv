import { useCallback, useEffect, useRef, useState } from 'react';
import { ErroDaApi } from './api/cliente';

/** Gives the focus to the title of the screen: when it opens, and when what had the focus goes away. */
export const focarTitulo = () => document.querySelector<HTMLElement>('main h1')?.focus();

/** A call that failed. Anything else is a mistake of the code, and is not hidden. */
function lerFalha(falha: unknown): ErroDaApi {
  if (falha instanceof ErroDaApi) return falha;
  throw falha;
}

/**
 * The path of a screen of records: it fetches when it opens, says that it is loading or what went wrong, tries again and tells what was done. `pagina` goes whole to the Page.
 * `buscar` comes from outside the component: a new function at each drawing would fetch without end. `atualizar` fetches again with the list still on the screen.
 */
export function useCadastro<Dados>(buscar: () => Promise<Dados>) {
  const [{ dados, falha }, setBusca] = useState<{ dados?: Dados; falha?: string }>({});
  const [aviso, avisar] = useState<string | null>(null);
  const ultima = useRef(0);
  const atualizar = useCallback(async () => {
    ultima.current += 1;
    const esta = ultima.current;
    const busca = await buscar().then((novos) => ({ dados: novos }), (causa) => ({ falha: lerFalha(causa).message }));
    // An answer that arrives after a newer call went out is old.
    if (esta === ultima.current) setBusca(busca);
  }, [buscar]);
  useEffect(() => { void atualizar(); }, [atualizar]);
  const tentarDeNovo = () => { setBusca({}); focarTitulo(); void atualizar(); };
  const pagina = {
    loading: !dados && !falha,
    failure: falha ? { message: falha, onRetry: tentarDeNovo } : undefined,
    notice: { tone: 'success' as const, message: aviso, onClose: () => { avisar(null); focarTitulo(); } },
  };
  return { dados, pagina, atualizar, avisar };
}

type Registro = { id: number; nome: string };
export type Erros<Valores> = Partial<Record<keyof Valores, string>>;
type Regras<Valores, Dados> = {
  /** What is wrong in each field, and what goes to the API, which only counts when nothing is wrong. */
  conferir: (valores: Valores) => { erros: Erros<Valores>; dados: Dados };
  salvar: (dados: Dados, id: number | null) => Promise<unknown>;
  /** The records on the screen, and the way to ask the API for them. */
  lista: readonly Registro[];
  listar: () => Promise<readonly Registro[]>;
  /** What the notice says after it is saved. */
  contar: (nome: string, novo: boolean) => string;
};
type Estado<Valores> = { inicio: Valores | null; valores: Valores | null; tentativas: number; enviando: boolean; erro: string | null };
const FECHADA = { inicio: null, valores: null, tentativas: 0, enviando: false, erro: null };

/**
 * The path of a window that saves a record: what is typed, what is wrong, sending it once and what came of it. `janela` goes whole to the FormDialog.
 * When the answer is lost, nobody knows whether it was saved. So before creating it again it looks for a record with that name that was not on the screen: if there is one, it is changed, and nothing is registered twice.
 */
export function useFicha<Valores extends { id: number | null }, Dados extends { nome: string }>({ atualizar, avisar }: Pick<ReturnType<typeof useCadastro>, 'atualizar' | 'avisar'>, { conferir, salvar, lista, listar, contar }: Regras<Valores, Dados>) {
  const [{ inicio, valores, tentativas, enviando, erro }, setEstado] = useState<Estado<Valores>>(FECHADA);
  const juntar = (parte: Partial<Estado<Valores>>) => setEstado((antes) => ({ ...antes, ...parte }));
  const perdida = useRef<{ nome: string; id: number | null } | null>(null);
  const conferida = valores && conferir(valores);

  const abrir = (iniciais: Valores) => {
    perdida.current = null;
    avisar(null);
    setEstado({ ...FECHADA, inicio: iniciais, valores: iniciais });
  };
  const fechar = () => {
    setEstado(FECHADA);
    if (perdida.current) void atualizar();
  };
  /** The number of the record that a lost answer may have left in the API. */
  const procurarPerdida = async () => {
    if (!perdida.current) return null;
    const { nome, id } = perdida.current;
    const achado = id ?? (await listar()).find((item) => item.nome === nome && !lista.some((daTela) => daTela.id === item.id))?.id ?? null;
    perdida.current = achado === null ? null : { nome, id: achado };
    return achado;
  };
  const enviar = async () => {
    if (!valores || !conferida || enviando) return;
    const { erros, dados } = conferida;
    const errada = Object.values(erros).some(Boolean);
    juntar({ tentativas: tentativas + 1, enviando: !errada, erro: null });
    if (errada) return;
    try {
      await salvar(dados, valores.id ?? (await procurarPerdida()));
      setEstado(FECHADA);
      avisar(contar(dados.nome, valores.id === null));
      void atualizar();
    } catch (causa) {
      const { status, message } = lerFalha(causa);
      const recusada = status >= 400 && status < 500;
      if (!recusada) perdida.current ??= { nome: dados.nome, id: valores.id };
      juntar({ enviando: false, erro: recusada ? message : `Não foi salvo. ${message}` });
    }
  };

  return {
    valores,
    erros: (tentativas > 0 && conferida ? conferida.erros : {}) as Erros<Valores>,
    abrir,
    mudar: (parte: Partial<Valores>) => setEstado((antes) => ({ ...antes, valores: antes.valores && { ...antes.valores, ...parte } })),
    janela: { open: valores !== null, changed: JSON.stringify(inicio) !== JSON.stringify(valores), attempts: tentativas, sending: enviando, error: erro, onSave: enviar, onClose: fechar },
  };
}
