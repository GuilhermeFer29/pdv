import { useRef, useState } from 'react';
import { lerFalha } from './cadastro';

type Acao = () => Promise<void>;
type Estado = { enviando: boolean; recusa: string | null; duvida: string | null; repetir: Acao | null };
const PARADO: Estado = { enviando: false, recusa: null, duvida: null, repetir: null };
export type Envio = ReturnType<typeof useEnvio>;

/**
 * The path of money that goes to the API, one send at a time. What the API refuses did not enter (`recusa`), and the person may change it and send it.
 * When the answer is lost nobody knows (`duvida`, which starts with `seSePerder`). Then the only way on is `repetir`: the same action, with the same data, that the API recognizes.
 * `perdido` is a send whose answer never came, from before the screen was opened: it starts in doubt.
 */
export function useEnvio(perdido: [acao: Acao, seSePerder: string] | null = null) {
  const duvidar = (acao: Acao, seSePerder: string, causa = 'Toque em Tentar de novo.'): Estado => ({ ...PARADO, duvida: `${seSePerder} ${causa} Nada é lançado duas vezes.`, repetir: () => enviar(acao, seSePerder) });
  const [estado, setEstado] = useState(() => (perdido ? duvidar(...perdido) : PARADO));
  const ocupado = useRef(false);
  const enviar = async (acao: Acao, seSePerder: string) => {
    if (ocupado.current) return;
    ocupado.current = true;
    setEstado((antes) => ({ ...antes, enviando: true, recusa: null }));
    const depois = await acao().then(() => PARADO, (causa): Estado => {
      const { status, message } = lerFalha(causa);
      return status >= 400 && status < 500 ? { ...PARADO, recusa: message } : duvidar(acao, seSePerder, message);
    });
    ocupado.current = false;
    setEstado(depois);
  };
  return { ...estado, enviar, recusar: (recusa: string | null) => setEstado((antes) => ({ ...antes, recusa })), limpar: () => setEstado(PARADO) };
}
