import { useRef, useState } from 'react';
import { lerFalha } from './cadastro';

type Acao = () => Promise<void>;
type Estado = { enviando: boolean; recusa: string | null; duvida: string | null; repetir: Acao | null };
const PARADO: Estado = { enviando: false, recusa: null, duvida: null, repetir: null };
export type Envio = ReturnType<typeof useEnvio>;

/**
 * The path of money that goes to the API, one send at a time. What the API refuses did not enter (`recusa`), and the person may change it and send it.
 * When the answer is lost nobody knows (`duvida`, which starts with `seSePerder`). Then the only way on is `repetir`: the same action, with the same data, that the API recognizes.
 */
export function useEnvio() {
  const [estado, setEstado] = useState(PARADO);
  const [ocupado, mexeu] = [useRef(false), useRef(false)];
  const enviar = async (acao: Acao, seSePerder: string) => {
    if (ocupado.current) return;
    ocupado.current = mexeu.current = true;
    setEstado((antes) => ({ ...antes, enviando: true, recusa: null }));
    const depois = await acao().then(() => PARADO, (causa): Estado => {
      const { status, message } = lerFalha(causa);
      if (status >= 400 && status < 500) return { ...PARADO, recusa: message };
      return { ...PARADO, duvida: `${seSePerder} ${message} Nada é lançado duas vezes.`, repetir: () => enviar(acao, seSePerder) };
    });
    ocupado.current = false;
    setEstado(depois);
  };
  /** Starts over, and says whether something was sent since the last time: then what is behind the window may be old. */
  const limpar = () => {
    const houve = mexeu.current;
    mexeu.current = false;
    setEstado(PARADO);
    return houve;
  };
  return { ...estado, enviar, recusar: (recusa: string | null) => setEstado((antes) => ({ ...antes, recusa })), limpar };
}
