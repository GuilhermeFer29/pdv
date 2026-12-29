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
 * The button at the foot of a card. When a card leaves, arrives or grows, the button of another order comes to be under a finger that was already on its way.
 * So a touch only counts when the button has been in the same place, with the same meaning, for a moment.
 */
function useFirme(sentido: string) {
  const rodape = useRef<HTMLDivElement>(null);
  const firme = useRef({ onde: '', desde: 0 });
  useLayoutEffect(() => {
    const onde = `${sentido} ${rodape.current?.offsetLeft} ${rodape.current?.offsetTop}`;
    if (onde !== firme.current.onde) firme.current = { onde, desde: Date.now() };
  });
  return { rodape, seFirme: (fazer: () => void) => () => { if (Date.now() - firme.current.desde >= FIRMEZA) fazer(); } };
}

type Props = { cartao: Cartao } & Pick<ReturnType<typeof useCartoes>, 'marcar' | 'desfazer' | 'envelhecer' | 'tirar'>;

/** One order of the kitchen, from the moment it arrives until it leaves the screen. */
export function CartaoDoPedido({ cartao: { pedido, passo, novo, enviando, falha }, marcar, desfazer, envelhecer, tirar }: Props) {
  const { id, tipo, nome, mesa, minutos, atrasado } = pedido;
  const titulo = useRef<HTMLHeadingElement>(null);
  const { rodape, seFirme } = useFirme(passo);
  useDepois(passo === 'pronto' && !enviando, PARA_DESFAZER, () => tirar(id));
  useDepois(novo, NOVIDADE, () => envelhecer(id));
  // The button that had the focus is gone. The title takes it, and not the next button: Enter pressed twice would undo it.
  useEffect(() => { if (document.activeElement === document.body) titulo.current?.focus({ preventScroll: true }); }, [passo, enviando]);

  const espera = [`${minutos} min`, atrasado && 'atrasado', novo && 'novo'].filter(Boolean).join(', ');
  const tom = atrasado ? 'late' : 'resting';
  const situacao = { preparar: { status: espera, tone: tom, edge: novo ? 'ready' : tom }, pronto: { status: 'pronto', tone: 'ready', edge: 'resting' }, saiu: { status: 'saiu da fila', tone: 'danger', edge: 'danger' } } as const;
  return (
    <KitchenCard number={pedido.numero} label={[TIPOS[tipo], nome, mesa && `Mesa ${mesa}`].filter(Boolean).join(' · ')} {...situacao[passo]} items={pedido.itens} titleRef={titulo} footerRef={rodape}
      message={passo === 'saiu' ? 'Cancelado ou já entregue. Não prepare mais.' : falha}
      cover={passo === 'pronto' && <Button variant="kitchen" disabled={enviando} onClick={() => desfazer(id)}>Desfazer</Button>}
      footer={passo === 'preparar' ? <Button variant="ready" disabled={enviando} onClick={seFirme(() => marcar(id))}>Pronto</Button> : passo === 'saiu' && <Button variant="kitchen" onClick={seFirme(() => tirar(id))}>Tirar da tela</Button>} />
  );
}
