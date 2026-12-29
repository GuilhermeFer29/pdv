import { useCallback, useEffect, useRef, useState } from 'react';

const NOTAS = [880, 1175]; // hertz: two short notes going up, which are heard over a hot plate
const [DURACAO, VOLUME] = [0.2, 0.6]; // seconds for each note, and the volume from 0 to 1

/** The sound of a new order, made by the browser itself. It only plays after a touch, so it starts as `desligado` until `ligar`. `impossivel` is a machine without sound: the screen says it and goes on. */
export function useSom() {
  const contexto = useRef<AudioContext | null>(null);
  const [som, setSom] = useState<'ligado' | 'desligado' | 'impossivel'>('desligado');
  useEffect(() => {
    try {
      const novo = (contexto.current = new AudioContext());
      const contar = () => setSom((antes) => (antes === 'impossivel' ? antes : novo.state === 'running' ? 'ligado' : 'desligado')); // the machine may also turn it off, as in a phone call
      novo.addEventListener('statechange', contar);
      return () => { novo.removeEventListener('statechange', contar); void novo.close(); };
    } catch { setSom('impossivel'); }
  }, []);
  const tocar = useCallback(() => {
    const saida = contexto.current;
    if (saida?.state !== 'running') return; // what is asked while it is off would all play together later
    try {
      NOTAS.forEach((frequency, i) => {
        const [nota, volume, inicio] = [new OscillatorNode(saida, { type: 'triangle', frequency }), new GainNode(saida), saida.currentTime + i * DURACAO];
        volume.gain.setValueAtTime(VOLUME, inicio);
        volume.gain.exponentialRampToValueAtTime(0.01, inicio + DURACAO); // it fades, so the end has no click
        nota.connect(volume).connect(saida.destination);
        nota.start(inicio);
        nota.stop(inicio + DURACAO);
      });
    } catch { setSom('impossivel'); }
  }, []);
  const ligar = () => contexto.current?.resume().then(tocar, () => undefined); // it plays once, so the person hears how it is; refused, it stays off and the button stays
  return { som, tocar, ligar };
}

/** Asks the machine to keep the screen on. The browser lets it go when the tab is hidden, so it asks again when the tab comes back. Without the feature, or refused, the machine sleeps as always. */
export function useTelaAcesa() {
  useEffect(() => {
    let saiu = false;
    let trava: WakeLockSentinel | undefined;
    // Browsers only have it in a safe address: https, or this same machine.
    const pedir = () => void (navigator.wakeLock as WakeLock | undefined)?.request('screen').then((nova) => { if (saiu) void nova.release(); else trava = nova; }, () => undefined);
    pedir();
    document.addEventListener('visibilitychange', pedir);
    return () => { saiu = true; document.removeEventListener('visibilitychange', pedir); void trava?.release(); };
  }, []);
}
