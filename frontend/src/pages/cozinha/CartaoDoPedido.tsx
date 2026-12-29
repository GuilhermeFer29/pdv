import { useEffect, useLayoutEffect, useRef } from 'react';
import { Button } from '../../components/Button';
import { KitchenCard } from '../../components/KitchenCard';
import type { Cartao, useCartoes } from './cartoes';

const TIPOS = { balcao: 'Balcão', retirada: 'Retirada', entrega: 'Entrega' };
const [PARA_DESFAZER, NOVIDADE, FIRMEZA] = [5000, 3000, 600]; // milliseconds

/** Calls `fazer` once, `espera` milliseconds after `quando` becomes true, if it still is. */
function useDepois(quando: boolean, espera: number, fazer: () => void) {
  useEffect(() => { if (!quando) return; const prazo = setTimeout(fazer, espera); return () => clearTimeout(prazo); }, [quando]);
}

/**
 * A touch that was already on its way must not act on the order that has just come to be under the finger.
 * So every button of a card only answers when the card has been at the same step and in the same place of the screen for a moment, whatever moved it: a card that left, a notice, or a scroll, which draws the screen again at each row because the foot counts the orders out of sight.
 */
function useFirme(passo: Cartao['passo']) {
  const cartao = useRef<HTMLElement>(null);
  const firme = useRef({ onde: '', desde: 0 });
  useLayoutEffect(() => {
    const { left, top, bottom } = cartao.current!.getBoundingClientRect();
    const onde = [passo, ...[left, top, bottom].map(Math.round)].join();
    if (onde !== firme.current.onde) firme.current = { onde, desde: performance.now() }; // and not Date.now(): the clock of the machine may go back
  });
  return { cartao, seFirme: (fazer: () => void) => () => { if (performance.now() - firme.current.desde >= FIRMEZA) fazer(); } };
}

type Props = { cartao: Cartao } & Pick<ReturnType<typeof useCartoes>, 'marcar' | 'desfazer' | 'envelhecer' | 'tirar'>;

/** One order of the kitchen, from the moment it arrives until it leaves the screen. */
export function CartaoDoPedido({ cartao: { pedido, passo, novo, enviando, falha }, marcar, desfazer, envelhecer, tirar }: Props) {
  const { id, tipo, nome, mesa, minutos, atrasado } = pedido;
  const titulo = useRef<HTMLHeadingElement>(null);
  const { cartao, seFirme } = useFirme(passo);
  useDepois(passo === 'pronto' && !enviando, PARA_DESFAZER, () => tirar(id));
  useDepois(novo, NOVIDADE, () => envelhecer(id));
  // The button that had the focus is gone. The title takes it, and not the next button: Enter pressed twice would undo it. Without scrolling: a card that has just arrived at the end would take the screen there.
  useEffect(() => { if (document.activeElement === document.body) titulo.current?.focus({ preventScroll: true }); }, [passo, enviando]);

  const espera = [`${minutos} min`, atrasado && 'atrasado', novo && 'novo'].filter(Boolean).join(', ');
  const tom = atrasado ? 'late' : 'resting';
  const situacao = { preparar: { status: espera, tone: tom, edge: novo ? 'ready' : tom }, pronto: { status: 'pronto', tone: 'ready', edge: 'resting' }, saiu: { status: 'saiu da fila', tone: 'danger', edge: 'danger' } } as const;
  return (
    <KitchenCard number={pedido.numero} label={[TIPOS[tipo], nome, mesa && `Mesa ${mesa}`].filter(Boolean).join(' · ')} {...situacao[passo]} items={pedido.itens} titleRef={titulo} cardRef={cartao}
      message={passo === 'saiu' ? 'Cancelado ou já entregue. Não prepare mais.' : falha}
      cover={passo === 'pronto' && <Button variant="kitchen" disabled={enviando} onClick={seFirme(() => desfazer(id))}>Desfazer</Button>}
      footer={passo === 'preparar' ? <Button variant="ready" disabled={enviando} onClick={seFirme(() => marcar(id))}>Pronto</Button> : passo === 'saiu' && <Button variant="kitchen" onClick={seFirme(() => tirar(id))}>Tirar da tela</Button>} />
  );
}
