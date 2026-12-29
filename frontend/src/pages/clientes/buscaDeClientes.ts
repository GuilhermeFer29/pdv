import { useCallback, useEffect, useState } from 'react';
import { buscarClientes, MAIS_NA_BUSCA } from '../../api/clientes';
import { useCadastro } from '../../cadastro';

const PAUSA = 300; // how long without a key, in milliseconds, until what was typed is searched
export const contarAchados = (quantos: number) =>
  quantos >= MAIS_NA_BUSCA ? `Os ${MAIS_NA_BUSCA} mais novos. Digite mais para achar outro.` : quantos === 0 ? 'Ninguém encontrado' : `${quantos} ${quantos === 1 ? 'cliente encontrado' : 'clientes encontrados'}`;
/** In the sale the search only starts with something that tells one client from another: 4 digits or 2 letters. */
export const bastaParaSugerir = (texto: string) => texto.replace(/\D/g, '').length >= 4 || texto.replace(/\P{L}/gu, '').length >= 2;

/**
 * The search for a client by a piece of the name or of the phone: it waits for the person to stop typing, and an answer that arrives late never takes the place of a newer one.
 * `procurada` is what is being searched, and `respondida` is the search that `clientes` answers. With `basta`, which comes from outside the component, what is too little is not searched and brings nobody; without it, an empty search brings the last ones that were registered.
 */
export function useBuscaDeClientes(basta?: (texto: string) => boolean) {
  const [digitado, setDigitado] = useState('');
  const [busca, setBusca] = useState('');
  const procurada = !basta || basta(digitado) ? digitado.trim() : '';
  useEffect(() => {
    const espera = setTimeout(() => setBusca(procurada), PAUSA);
    return () => clearTimeout(espera);
  }, [procurada]);
  const tela = useCadastro(useCallback(async () => ({ busca, clientes: basta && !busca ? [] : await buscarClientes(busca) }), [busca, basta]));
  const { clientes, ...respondida } = tela.dados ?? { busca: '', clientes: [] };
  return { digitado, setDigitado, procurada, respondida, procurando: respondida.busca !== procurada, clientes, tela };
}
export type BuscaDeClientes = ReturnType<typeof useBuscaDeClientes>;
