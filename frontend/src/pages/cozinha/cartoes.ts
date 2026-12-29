import { useState } from 'react';
import { desfazerPronto, marcarPronto, verFila, type PedidoDaCozinha } from '../../api/cozinha';
import { lerFalha } from '../../cadastro';
import { useRepetir } from '../../repetir';

const INTERVALO = 3000;
/** `pronto` was marked here and can still be undone. `saiu` left the queue without being marked: it was cancelled or delivered. */
export interface Cartao { pedido: PedidoDaCozinha; passo: 'preparar' | 'pronto' | 'saiu'; novo: boolean; enviando: boolean; falha: string | null }

/** What a card becomes with a new reading, or null when it leaves the screen. */
function ler(cartao: Cartao, lido: PedidoDaCozinha | undefined): Cartao | null {
  if (cartao.enviando) return cartao; // the answer of the touch decides, and another reading comes after it
  if (lido?.preparo === 'na_fila') return { ...cartao, pedido: lido, passo: 'preparar', falha: cartao.passo === 'preparar' ? cartao.falha : null };
  if (cartao.passo !== 'preparar') return cartao;
  if (!lido) return { ...cartao, passo: 'saiu', falha: null };
  // Ready: marked on another machine or, after a failure here, by the touch whose answer was lost.
  return cartao.falha ? { ...cartao, passo: 'pronto', falha: null } : null;
}

type Tela = { lida?: PedidoDaCozinha[]; vistos: ReadonlySet<number>; cartoes: Cartao[]; chegaram: number[] };
function juntar({ lida, vistos, cartoes, chegaram }: Tela, fila: PedidoDaCozinha[]): Tela {
  const ficam = cartoes.flatMap((cartao) => ler(cartao, fila.find(({ id }) => id === cartao.pedido.id)) ?? []);
  const entram = fila.filter(({ id, preparo }) => preparo === 'na_fila' && !cartoes.some(({ pedido }) => pedido.id === id))
    .map((pedido): Cartao => ({ pedido, passo: 'preparar', novo: lida !== undefined && !vistos.has(pedido.id), enviando: false, falha: null })); // what was there when the screen opened is not new
  const novos = entram.filter(({ novo }) => novo).map(({ pedido }) => pedido.numero);
  return {
    lida: fila, vistos: new Set([...vistos, ...fila.map(({ id }) => id)]), chegaram: novos.length ? novos : chegaram,
    cartoes: [...ficam, ...entram].sort((um, outro) => um.pedido.id - outro.pedido.id), // the oldest first: `id` grows as the orders come in, and `numero` starts again each day
  };
}

/** The cards of the kitchen: what the API says every 3 seconds, together with what was touched here. `chegaram` has the numbers of the last orders that came in, and only changes when others do. */
export function useCartoes() {
  const { dados: fila, semRespostaDesde, atualizar } = useRepetir(verFila, INTERVALO, true); // also with the tab hidden: a new order makes a sound
  const [tela, setTela] = useState<Tela>({ vistos: new Set(), cartoes: [], chegaram: [] });
  if (fila && fila !== tela.lida) setTela(juntar(tela, fila));
  const mudar = (id: number, parte: Partial<Cartao>) => setTela((antes) => ({ ...antes, cartoes: antes.cartoes.map((cartao) => (cartao.pedido.id === id ? { ...cartao, ...parte } : cartao)) }));
  const enviar = (acao: typeof marcarPronto, passo: Cartao['passo'], seFalhar: string) => async (id: number) => {
    mudar(id, { enviando: true, falha: null });
    mudar(id, await acao(id).then(() => ({ enviando: false, passo }), (causa) => {
      const { status, message } = lerFalha(causa);
      return { enviando: false, falha: `${seFalhar} ${status >= 400 && status < 500 ? message : 'Toque de novo.'}` };
    }));
    void atualizar();
  };
  return {
    cartoes: tela.cartoes, chegaram: tela.chegaram, semRespostaDesde, carregando: !fila && semRespostaDesde === null, vazia: fila !== undefined && !tela.cartoes.length,
    marcar: enviar(marcarPronto, 'pronto', 'Não foi marcado.'),
    desfazer: enviar(desfazerPronto, 'preparar', 'Não foi desfeito.'),
    envelhecer: (id: number) => mudar(id, { novo: false }),
    tirar: (id: number) => setTela((antes) => ({ ...antes, cartoes: antes.cartoes.filter(({ pedido }) => pedido.id !== id) })),
  };
}
