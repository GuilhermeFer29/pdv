import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { lerFalha } from './cadastro';

type Estado<Dados> = { dados?: Dados; semRespostaDesde: number | null };
const COMECO = { semRespostaDesde: null };

/**
 * Asks the API again every `intervalo` milliseconds, so the screen shows what the other machines did, but not while it still waits for an answer. `buscar` comes from outside the component or from a `useCallback`: another one is another question, which starts without data.
 * A failure keeps the last answer and says since when there is no new one (`semRespostaDesde`, null when all is well). An answer that arrives after a newer one is thrown away.
 * `atualizar` asks at once, and whatever was asked before it no longer counts: the screen calls it after it changes something, and gets what came.
 * With the tab hidden it stops, and asks when the tab comes back, unless `mesmoEscondida`.
 */
export function useRepetir<Dados>(buscar: () => Promise<Dados>, intervalo: number, mesmoEscondida = false) {
  const [{ de, ...estado }, setEstado] = useState<Estado<Dados> & { de: unknown }>({ ...COMECO, de: buscar });
  const vez = useRef({ pedida: 0, respondida: 0, certaEm: 0 });
  const perguntar = useCallback(async () => {
    const esta = (vez.current.pedida += 1);
    vez.current.certaEm ||= Date.now(); // before the first answer, it counts from the opening of the screen
    const resposta = await buscar().then((dados) => ({ dados }), (causa) => { lerFalha(causa); return null; });
    if (esta <= vez.current.respondida) return resposta?.dados;
    vez.current.respondida = esta;
    if (resposta) vez.current.certaEm = Date.now();
    setEstado((antes) => ({ ...(resposta ?? (antes.de === buscar ? antes : {})), semRespostaDesde: resposta ? null : vez.current.certaEm, de: buscar }));
    return resposta?.dados;
  }, [buscar]);
  useEffect(() => {
    const seLivre = () => { if ((mesmoEscondida || !document.hidden) && vez.current.respondida === vez.current.pedida) void perguntar(); };
    void perguntar();
    const relogio = setInterval(seLivre, intervalo);
    document.addEventListener('visibilitychange', seLivre);
    return () => { clearInterval(relogio); document.removeEventListener('visibilitychange', seLivre); };
  }, [perguntar, intervalo, mesmoEscondida]);
  return { ...(de === buscar ? estado : (COMECO as Estado<Dados>)), atualizar: useCallback(() => { vez.current.respondida = vez.current.pedida; return perguntar(); }, [perguntar]) };
}

/** The class that takes the touches away from a place for a moment after `oQue` is there changes, by itself or because of a touch: the finger that is on its way was meant for what was there before. The keyboard goes on. */
export function useAssentar(oQue: string) {
  const [assentado, setAssentado] = useState(true);
  useLayoutEffect(() => { setAssentado(false); const relogio = setTimeout(() => setAssentado(true), 300); return () => clearTimeout(relogio); }, [oQue]);
  return assentado ? '' : 'pointer-events-none';
}
