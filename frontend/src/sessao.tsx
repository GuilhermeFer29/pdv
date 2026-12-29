import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { verQuemEntrou, type Sessao } from './api/acesso';
import { CHAVE_DA_SESSAO, guardarSessao, lerSessao, SESSAO_TERMINOU } from './api/cliente';

interface Valor {
  sessao: Sessao | null;
  /** The API refused the session: the person did not leave, so the screen says why it is asking again. */
  terminou: boolean;
  /** The person left by the button: whoever enters next starts at the first screen, and not where this one was. */
  saiu: boolean;
  entrar: (sessao: Sessao) => void;
  sair: () => void;
  /** The store has a new name: the menu shows it at once, in every tab. */
  mudarLoja: (loja: string) => void;
}

const Contexto = createContext<Valor | null>(null);

/**
 * Who is using the system. The stored session opens the screen at once and is checked behind it: nobody waits for the check, and the API checks every call anyway.
 * Only a 401 ends it. Without a connection, or with the API down, it stays as it was.
 */
export function ProvedorDeSessao({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState(() => ({ sessao: lerSessao(), terminou: false, saiu: false }));
  const trocar = (sessao: Sessao | null) => {
    guardarSessao(sessao);
    setEstado({ sessao, terminou: false, saiu: !sessao });
  };

  useEffect(() => {
    const ouvintes = new AbortController();
    const { signal } = ouvintes;
    window.addEventListener(SESSAO_TERMINOU, () => setEstado({ sessao: null, terminou: true, saiu: false }), { signal });
    // Another tab entered or left. Without a key, everything was erased.
    window.addEventListener('storage', ({ key }) => (key ?? CHAVE_DA_SESSAO) === CHAVE_DA_SESSAO && setEstado({ sessao: lerSessao(), terminou: false, saiu: false }), { signal });
    const guardada = lerSessao();
    if (guardada) {
      // The person may leave while the answer is on its way. A failure needs nothing: a 401 has already ended the session, and anything else keeps it.
      // An answer older than a new name of the store does not bring the old one back.
      const continua = () => { const agora = lerSessao(); return agora?.token === guardada.token && agora.loja === guardada.loja; };
      verQuemEntrou().then((eu) => continua() && trocar({ ...guardada, ...eu }), () => undefined);
    }
    return () => ouvintes.abort();
  }, []);

  const mudarLoja = (loja: string) => {
    const agora = lerSessao();
    if (agora) trocar({ ...agora, loja });
  };
  return <Contexto value={{ ...estado, entrar: trocar, sair: () => trocar(null), mudarLoja }}>{children}</Contexto>;
}

export function useSessao(): Valor {
  const valor = useContext(Contexto);
  if (!valor) throw new Error('useSessao precisa estar dentro de ProvedorDeSessao');
  return valor;
}
