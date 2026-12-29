import { useEffect, useEffectEvent } from 'react';

const RAPIDO = 50; // milliseconds from one key to the next: a reader takes about 10, and no person types that fast
const MENOR_CODIGO = 4; // the limit of the API

/** Before the first digit: the field that has the focus, if it is one, and what is in it. */
const comecar = (alvo: EventTarget | null) => {
  const campo = alvo instanceof HTMLInputElement && alvo.type === 'text' ? alvo : null;
  return { codigo: '', quando: -Infinity, campo, antes: campo?.value ?? '' };
};

/**
 * A barcode reader is a keyboard: it types the digits and presses Enter, wherever the focus is. Digits that come that fast, with Enter at the end, are a code and go to `aoLer`:
 * that Enter presses no button, and the field that was in focus goes back to what it had. What a person types stays where it is. It listens before anything in the page, and only while it is `ligado`.
 */
export function useLeitor(ligado: boolean, aoLer: (codigo: string) => void) {
  const ler = useEffectEvent(aoLer);
  useEffect(() => {
    if (!ligado) return;
    let lido = comecar(null);
    const ouvir = (tecla: KeyboardEvent) => {
      const { codigo, campo, antes } = tecla.timeStamp - lido.quando <= RAPIDO ? lido : comecar(tecla.target);
      lido = /^\d$/.test(tecla.key) ? { codigo: codigo + tecla.key, quando: tecla.timeStamp, campo, antes } : comecar(null);
      if (tecla.key !== 'Enter' || codigo.length < MENOR_CODIGO) return;
      tecla.preventDefault();
      tecla.stopPropagation();
      if (campo) {
        // React only hears of a value that is written like this: by the setter of the browser, and with the event of who types.
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(campo, antes);
        campo.dispatchEvent(new Event('input', { bubbles: true }));
      }
      ler(codigo);
    };
    window.addEventListener('keydown', ouvir, { capture: true });
    return () => window.removeEventListener('keydown', ouvir, { capture: true });
  }, [ligado]);
}
