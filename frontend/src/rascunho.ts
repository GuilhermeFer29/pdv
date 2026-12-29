import { useEffect, useEffectEvent, useRef } from 'react';
import { lerSessao } from './api/cliente';
import { lerNumeroDeQuemEntrou } from './api/loja';

/** What was in the open windows when the session ended, in the memory of this page only: nothing typed about a client goes to the browser, and the person enters again without reloading. */
const guardados = new Map<string, { de: string; valor: unknown }>();
export const esquecerRascunhos = () => guardados.clear();
/** The number of who is in or, in a session that does not say it, the store and the name. */
const lerQuem = () => { const sessao = lerSessao(); return sessao && String(lerNumeroDeQuemEntrou(sessao.token) || JSON.stringify([sessao.loja, sessao.nome])); };

/**
 * Keeps what is in a window when the session ends under it, whatever call or tab ended it, and gives it back once, to the same person (`retomar`), when the screen opens again and is `pronto`.
 * `ler` says what there is to keep, or `null`, and never has a password. Whoever leaves by the button leaves nothing (`esquecerRascunhos`).
 */
export function useRascunho<Valor>(chave: string | undefined, ler: () => Valor | null, retomar: (valor: Valor) => void, pronto = true) {
  const quem = useRef<string | null>(null);
  const guardar = useEffectEvent(() => {
    const valor = ler();
    if (chave && quem.current && valor !== null && !lerSessao()) guardados.set(chave, { de: quem.current, valor });
  });
  const devolver = useEffectEvent(() => {
    const guardado = guardados.get(chave ?? '');
    guardados.delete(chave ?? '');
    if (guardado?.de === lerQuem()) retomar(guardado!.valor as Valor);
  });
  useEffect(() => { quem.current = lerQuem() ?? quem.current; });
  useEffect(() => { if (pronto) devolver(); }, [pronto]);
  useEffect(() => () => guardar(), []);
}
