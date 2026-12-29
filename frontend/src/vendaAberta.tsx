import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useSessao } from './sessao';
import { lerRegistrado, type Venda } from './venda';

const nova = (): Venda => ({ identificador: crypto.randomUUID(), tipo: 'balcao', nome: '', mesa: '', cliente: null, endereco: null, taxa: '', linhas: [], envio: null });
type Valor = { venda: Venda; mudar: (como: (antes: Venda) => Partial<Omit<Venda, 'identificador' | 'envio'>>) => void; marcar: (envio: Venda['envio']) => void; recomecar: () => void };
const Contexto = createContext<Valor | null>(null);

/**
 * The order being put together. It lives above the screens, so whoever leaves the sale and comes back finds it, also after a session that ended. Leaving by the button throws it away, and so does reloading the page.
 * `mudar` changes what is in it. The number that the API recognizes (`identificador`) is born with the order: only what changes after a refusal is another order. `marcar` keeps what came of sending it. An order that the API registered stays as it is, whatever comes later, until `recomecar`.
 */
export function ProvedorDeVenda({ children }: { children: ReactNode }) {
  const [venda, setVenda] = useState(nova);
  const { saiu } = useSessao();
  useEffect(() => { if (saiu) setVenda(nova()); }, [saiu]);
  const trocar = (como: (antes: Venda) => Partial<Venda>) => setVenda((antes) => (lerRegistrado(antes) ? antes : { ...antes, ...como(antes) }));
  const valor: Valor = {
    venda,
    mudar: (como) => trocar((antes) => ({ ...como(antes), envio: null, identificador: antes.envio === 'recusado' ? crypto.randomUUID() : antes.identificador })),
    marcar: (envio) => trocar(() => ({ envio })),
    recomecar: () => setVenda(nova()),
  };
  return <Contexto value={valor}>{children}</Contexto>;
}
export const useVenda = () => useContext(Contexto)!; // App puts every screen inside the provider
