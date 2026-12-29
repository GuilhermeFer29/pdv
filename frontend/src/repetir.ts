import { useCallback, useEffect, useRef, useState } from 'react';
import { lerFalha } from './cadastro';

type Estado<Dados> = { buscar: unknown; dados?: Dados; falha?: string; desde?: string };

/**
 * Asks the API for the same thing again and again: when it starts, every `ms` milliseconds and as soon as the person comes back to the tab. With the tab hidden it stops, and it never asks again while it still waits for an answer.
 * A failure keeps the data: `falha` is its sentence, until the next good answer, and `desde` is the instant of the last good one. An answer that arrives after a newer one is thrown away.
 * `buscar` comes from outside the component or from a `useCallback`: another one is another question, which starts without data. `atualizar` asks now, such as after something was changed.
 */
export function useRepetir<Dados>(buscar: () => Promise<Dados>, ms: number) {
  const [estado, setEstado] = useState<Estado<Dados>>({ buscar });
  const chamadas = useRef({ feitas: 0, mostrada: 0, esperando: 0 });
  const atualizar = useCallback(async () => {
    const { current: conta } = chamadas;
    const esta = (conta.feitas += 1);
    conta.esperando += 1;
    const resposta = await buscar().then((dados) => ({ dados, falha: undefined, desde: new Date().toISOString() }), (causa) => ({ falha: lerFalha(causa).message })).finally(() => { conta.esperando -= 1; });
    if (esta < conta.mostrada) return;
    conta.mostrada = esta;
    setEstado((antes) => ({ ...(antes.buscar === buscar && antes), ...resposta, buscar }));
  }, [buscar]);
  useEffect(() => {
    const perguntar = () => { if (!document.hidden && !chamadas.current.esperando) void atualizar(); };
    void atualizar();
    const relogio = setInterval(perguntar, ms);
    document.addEventListener('visibilitychange', perguntar);
    return () => { clearInterval(relogio); document.removeEventListener('visibilitychange', perguntar); };
  }, [atualizar, ms]);
  const { dados, falha, desde }: Omit<Estado<Dados>, 'buscar'> = estado.buscar === buscar ? estado : {};
  return { dados, falha, desde, atualizar };
}
