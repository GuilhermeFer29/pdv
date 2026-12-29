import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { lerFalha } from './cadastro';
import { formatarEspera } from './formato';

/**
 * Asks the API for the same thing again and again, every `intervalo` milliseconds and as soon as someone asks (`atualizar`, which hands over what came). `buscar` comes from outside the component. With the tab hidden it stops, and when the tab comes back it asks at once. An answer that arrives after a newer one is thrown away, also when the newer one is a failure.
 * A failure takes nothing from the screen: `parada` says for how long nothing has arrived ("8 min"), and is `null` while all is well.
 */
export function useRepetir<Dados>(buscar: () => Promise<Dados>, intervalo: number) {
  const [estado, setEstado] = useState<{ dados?: Dados; parada: string | null }>({ parada: null });
  const vez = useRef({ saiu: 0, chegou: 0, certa: Date.now() });
  const atualizar = useCallback(async () => {
    const esta = (vez.current.saiu += 1);
    const resposta = await buscar().then((dados) => ({ dados }), (causa) => void lerFalha(causa));
    if (esta < vez.current.chegou) return resposta?.dados;
    vez.current.chegou = esta;
    if (resposta) vez.current.certa = Date.now();
    const espera = formatarEspera(new Date(vez.current.certa).toISOString(), Date.now());
    setEstado((antes) => (resposta ? { ...resposta, parada: null } : { ...antes, parada: espera === '0 min' ? 'menos de 1 min' : espera }));
    return resposta?.dados;
  }, [buscar]);
  useEffect(() => {
    const seVisivel = () => { if (!document.hidden) void atualizar(); };
    seVisivel();
    const relogio = setInterval(seVisivel, intervalo);
    document.addEventListener('visibilitychange', seVisivel);
    return () => { clearInterval(relogio); document.removeEventListener('visibilitychange', seVisivel); };
  }, [atualizar, intervalo]);
  return { ...estado, atualizar };
}

/** The class that takes the touches away from a place for a moment after `oQue` is there changes, by itself or because of a touch: the finger that is on its way was meant for what was there before. The keyboard goes on. */
export function useAssentar(oQue: string) {
  const [assentado, setAssentado] = useState(true);
  useLayoutEffect(() => { setAssentado(false); const relogio = setTimeout(() => setAssentado(true), 300); return () => clearTimeout(relogio); }, [oQue]);
  return assentado ? '' : 'pointer-events-none';
}
