import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { abrirSessao, type Sessao } from './api/acesso';
import { guardarSessao, lerSessao, SESSAO_TERMINOU } from './api/cliente';

interface Valor {
  sessao: Sessao | null;
  /** The API refused the session: the person did not leave, so the screen says why it is asking again. */
  terminou: boolean;
  entrar: (email: string, senha: string) => Promise<void>;
  sair: () => void;
}

const Contexto = createContext<Valor | null>(null);

/** Who is using the system. The stored session opens the screen at once: the API checks every call, and a 401 ends it. */
export function ProvedorDeSessao({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState(() => ({ sessao: lerSessao(), terminou: false }));
  const trocar = (sessao: Sessao | null) => {
    guardarSessao(sessao);
    setEstado({ sessao, terminou: false });
  };

  useEffect(() => {
    const terminar = () => setEstado({ sessao: null, terminou: true });
    window.addEventListener(SESSAO_TERMINOU, terminar);
    return () => window.removeEventListener(SESSAO_TERMINOU, terminar);
  }, []);

  return <Contexto value={{ ...estado, entrar: async (email, senha) => trocar(await abrirSessao(email, senha)), sair: () => trocar(null) }}>{children}</Contexto>;
}

export function useSessao(): Valor {
  const valor = useContext(Contexto);
  if (!valor) throw new Error('useSessao precisa estar dentro de ProvedorDeSessao');
  return valor;
}
