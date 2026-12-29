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
 * If it fails, `dados` stays: a window opened over the list still needs the record that it is changing.
 */
export function useCadastro<Dados>(buscar: () => Promise<Dados>) {
  const [{ dados, falha }, setBusca] = useState<{ dados?: Dados; falha?: string }>({});
  const [aviso, avisar] = useState<string | null>(null);
  const ultima = useRef(0);
  const atualizar = useCallback(async () => {
    ultima.current += 1;
    const esta = ultima.current;
    const busca = await buscar().then((novos) => ({ dados: novos, falha: undefined }), (causa) => ({ falha: lerFalha(causa).message }));
    // An answer that arrives after a newer call went out is old.
    if (esta === ultima.current) setBusca((antes) => ({ ...antes, ...busca }));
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

type Registros = readonly { id: number; nome: string }[];
export type Erros<Valores> = Partial<Record<keyof Valores, string>>;
export type Campos<Valores> = { valores: Valores; erros: Erros<Valores>; mudar: (parte: Partial<Valores>) => void };
/** What a TextField needs to write one field of a record. With "off" the browser does not keep what was typed to offer it later. */
export const ligar = <Valores>({ valores, erros, mudar }: Campos<Valores>, campo: keyof Valores & string) => ({
  value: String(valores[campo]), error: erros[campo], autoComplete: 'off', onChange: (evento: { target: { value: string } }) => mudar({ [campo]: evento.target.value } as Partial<Valores>),
});
/** `conferir` says what is wrong in each field and what goes to the API, which only counts when nothing is wrong. `lista` is what the screen shows, and `listar` asks the API for it: it receives what was sent when the answer was lost, and what goes now. `contar` writes the notice of what was saved. `unico` is the field that two records never share: when the API refuses it (409), the sentence goes below it. */
type Regras<Valores, Dados> = {
  conferir: (valores: Valores) => { erros: Erros<Valores>; dados: Dados };
  salvar: (dados: Dados, id: number | null) => Promise<unknown>;
  lista: Registros;
  listar: (enviados: Dados, agora: Dados) => Promise<Registros>;
  contar: (nome: string, novo: boolean) => string;
  unico?: keyof Valores & keyof Dados;
};
type Estado<Valores> = { inicio: Valores | null; valores: Valores | null; tentativas: number; enviando: boolean; erro: string | null; repetido: Valores | null };
const FECHADA = { inicio: null, valores: null, tentativas: 0, enviando: false, erro: null, repetido: null };

/**
 * The path of a window that saves a record: what is typed, what is wrong, sending it once and what came of it. `janela` goes whole to the FormDialog.
 * When the answer is lost, nobody knows whether it was saved. So before creating it again it looks for a record with that name that was not on the screen: if there is one, it is changed, and nothing is registered twice.
 */
export function useFicha<Valores extends { id: number | null }, Dados extends { nome: string }>({ atualizar, avisar }: Pick<ReturnType<typeof useCadastro>, 'atualizar' | 'avisar'>, { conferir, salvar, lista, listar, contar, unico }: Regras<Valores, Dados>) {
  const [{ inicio, valores, tentativas, enviando, erro, repetido }, setEstado] = useState<Estado<Valores>>(FECHADA);
  const juntar = (parte: Partial<Estado<Valores>>) => setEstado((antes) => ({ ...antes, ...parte }));
  const perdida = useRef<{ dados: Dados; id: number | null } | null>(null);
  const conferida = valores && conferir(valores);
  // `repetido` is what was typed when the API refused it. The sentence leaves when the person changes that field.
  const noCampo = unico && repetido && valores?.[unico] === repetido[unico] ? { [unico]: erro } : {};

  const abrir = (iniciais: Valores) => {
    perdida.current = null;
    avisar(null);
    setEstado({ ...FECHADA, inicio: iniciais, valores: iniciais });
  };
  const fechar = () => {
    setEstado(FECHADA);
    if (perdida.current || repetido) void atualizar();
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
      setEstado(FECHADA);
      avisar(contar(dados.nome, valores.id === null));
      void atualizar();
    } catch (causa) {
      const { status, message } = lerFalha(causa);
      const recusada = status >= 400 && status < 500;
      if (!recusada) perdida.current ??= { dados, id: valores.id };
      // One more attempt takes the focus to the field that the API refused.
      if (unico && status === 409) juntar({ enviando: false, erro: message, repetido: valores, tentativas: tentativas + 2 });
      else juntar({ enviando: false, erro: recusada ? message : `Não foi salvo. ${message}` });
    }
  };

  return {
    valores,
    erros: { ...(tentativas > 0 && conferida?.erros), ...noCampo } as Erros<Valores>,
    abrir,
    mudar: (parte: Partial<Valores>) => setEstado((antes) => ({ ...antes, valores: antes.valores && { ...antes.valores, ...parte } })),
    janela: { open: valores !== null, changed: JSON.stringify(inicio) !== JSON.stringify(valores), attempts: tentativas, sending: enviando, error: repetido ? null : erro, onSave: enviar, onClose: fechar },
  };
}
