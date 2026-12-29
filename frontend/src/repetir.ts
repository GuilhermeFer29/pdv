import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { lerFalha } from './cadastro';

/**
 * Asks the API again every `intervalo` milliseconds, so the screen shows what the other machines did. `buscar` comes from outside the component: a new function at each drawing would start over without end.
 * A failure keeps the last answer and says since when there is no new one (`semRespostaDesde`, null when all is well). An answer that arrives after a newer one is thrown away.
 * `atualizar` asks at once, and whatever was asked before it no longer counts: the screen calls it after it changes something, and gets what came.
 * With the tab hidden it stops, and asks when the tab comes back, unless `mesmoEscondida`.
 */
export function useRepetir<Dados>(buscar: () => Promise<Dados>, intervalo: number, mesmoEscondida = false) {
  const [estado, setEstado] = useState<{ dados?: Dados; semRespostaDesde: number | null }>({ semRespostaDesde: null });
  const vez = useRef({ pedida: 0, respondida: 0, certaEm: 0 });
  const perguntar = useCallback(async () => {
    const esta = (vez.current.pedida += 1);
    vez.current.certaEm ||= Date.now(); // before the first answer, it counts from the opening of the screen
    const resposta = await buscar().then((dados) => ({ dados }), (causa) => { lerFalha(causa); return null; });
    if (esta <= vez.current.respondida) return resposta?.dados;
    vez.current.respondida = esta;
    if (resposta) vez.current.certaEm = Date.now();
    setEstado((antes) => (resposta ? { ...resposta, semRespostaDesde: null } : { ...antes, semRespostaDesde: vez.current.certaEm }));
    return resposta?.dados;
  }, [buscar]);
  useEffect(() => {
    const seVisivel = () => { if (!document.hidden) void perguntar(); };
    void perguntar();
    const relogio = setInterval(mesmoEscondida ? perguntar : seVisivel, intervalo);
    document.addEventListener('visibilitychange', seVisivel);
    return () => { clearInterval(relogio); document.removeEventListener('visibilitychange', seVisivel); };
  }, [perguntar, intervalo, mesmoEscondida]);
  return { ...estado, atualizar: useCallback(() => { vez.current.respondida = vez.current.pedida; return perguntar(); }, [perguntar]) };
}

/** The class that takes the touches away from a place for a moment after `oQue` is there changes, by itself or because of a touch: the finger that is on its way was meant for what was there before. The keyboard goes on. */
export function useAssentar(oQue: string) {
  const [assentado, setAssentado] = useState(true);
  useLayoutEffect(() => { setAssentado(false); const relogio = setTimeout(() => setAssentado(true), 300); return () => clearTimeout(relogio); }, [oQue]);
  return assentado ? '' : 'pointer-events-none';
}
