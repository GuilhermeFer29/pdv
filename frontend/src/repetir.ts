import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { focarTitulo, lerFalha } from './cadastro';
import { formatarEspera } from './formato';

type Estado<Dados> = { dados?: Dados; falha?: string; semRespostaDesde: number | null };
const COMECO = { semRespostaDesde: null };

/**
 * Asks the API again every `intervalo` milliseconds, so the screen shows what the other machines did, but not while it still waits for an answer. `buscar` comes from outside the component or from a `useCallback`: another one is another question, which starts without data.
 * A failure keeps the last answer and says since when there is no new one (`semRespostaDesde`, null when all is well). An answer that arrives after a newer one is thrown away.
 * `atualizar` asks at once, and whatever was asked before it no longer counts: the screen calls it after it changes something, and gets what came.
 * With the tab hidden it stops, and asks when the tab comes back, unless `mesmoEscondida`. Without an `intervalo` it asks only once. `falha` is what went wrong the last time.
 */
export function useRepetir<Dados>(buscar: () => Promise<Dados>, intervalo: number | null, mesmoEscondida = false) {
  const [{ de, ...estado }, setEstado] = useState<Estado<Dados> & { de: unknown }>({ ...COMECO, de: buscar });
  const vez = useRef({ pedida: 0, respondida: 0, certaEm: 0, falha: '' });
  const perguntar = useCallback(async () => {
    const esta = (vez.current.pedida += 1);
    vez.current.certaEm ||= Date.now(); // before the first answer, it counts from the opening of the screen
    const resposta = await buscar().then((dados) => ({ dados }), (causa) => { vez.current.falha = lerFalha(causa).message; return null; });
    if (esta <= vez.current.respondida) return resposta?.dados;
    vez.current.respondida = esta;
    if (resposta) vez.current.certaEm = Date.now();
    setEstado((antes) => ({ ...(resposta ?? (antes.de === buscar ? antes : {})), falha: resposta ? undefined : vez.current.falha, semRespostaDesde: resposta ? null : vez.current.certaEm, de: buscar }));
    return resposta?.dados;
  }, [buscar]);
  useEffect(() => {
    const seLivre = () => { if ((mesmoEscondida || !document.hidden) && vez.current.respondida === vez.current.pedida) void perguntar(); };
    void perguntar();
    if (intervalo === null) return;
    const relogio = setInterval(seLivre, intervalo);
    document.addEventListener('visibilitychange', seLivre);
    return () => { clearInterval(relogio); document.removeEventListener('visibilitychange', seLivre); };
  }, [perguntar, intervalo, mesmoEscondida]);
  return { ...(de === buscar ? estado : (COMECO as Estado<Dados>)), atualizar: useCallback(() => { vez.current.respondida = vez.current.pedida; return perguntar(); }, [perguntar]) };
}

/** What a screen says while it shows an old answer, or `null` when it has the last one. */
export const dizerParada = (desde: number | null, oQue: string) => desde && `${oQue} está parada há ${formatarEspera(new Date(desde).toISOString(), Date.now()).replace(/^0/, 'menos de 1')}: o sistema não responde. Ela volta a andar sozinha.`;

/** The path of useCadastro for a screen that follows the store by itself. Nothing in it goes away while the new answer is on its way, nor when it does not come: then it says for how long it has been still, after what was done, which may have the change to give back. */
export function useAoVivo<Dados>(buscar: () => Promise<Dados>, intervalo: number | null) {
  const { dados, falha, semRespostaDesde, atualizar } = useRepetir(buscar, intervalo);
  const [aviso, avisar] = useState<string | null>(null);
  const parada = dados ? dizerParada(semRespostaDesde, 'Esta tela') : null;
  const notice = parada && !aviso ? { tone: 'warning' as const, message: parada } : { tone: 'success' as const, message: aviso && [aviso, parada].filter(Boolean).join(' '), onClose: () => { avisar(null); focarTitulo(); } };
  return { dados, atualizar, avisar, pagina: { loading: !dados && !falha, failure: !dados && falha ? { message: falha, onRetry: () => { focarTitulo(); void atualizar(); } } : undefined, notice } };
}

/** The class that takes the touches away from a place for a moment after `oQue` is there changes, by itself or because of a touch: the finger that is on its way was meant for what was there before. The keyboard goes on. */
export function useAssentar(oQue: string) {
  const [assentado, setAssentado] = useState(true);
  useLayoutEffect(() => { setAssentado(false); const relogio = setTimeout(() => setAssentado(true), 300); return () => clearTimeout(relogio); }, [oQue]);
  return assentado ? '' : 'pointer-events-none';
}
