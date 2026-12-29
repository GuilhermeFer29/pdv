import { useId, type ReactNode, type Ref } from 'react';
import type { ItemDaCozinha } from '../api/cozinha';

// A border of 3 px, as in the drawing: the ring grows inwards, so nothing moves when it comes and goes.
const TONES = {
  resting: { edge: 'border-kitchen-border', words: 'text-kitchen-muted' },
  late: { edge: 'border-kitchen-late inset-ring-2 inset-ring-kitchen-late', words: 'text-kitchen-late' },
  ready: { edge: 'border-kitchen-ready inset-ring-2 inset-ring-kitchen-ready', words: 'text-kitchen-ready' },
  danger: { edge: 'border-kitchen-danger inset-ring-2 inset-ring-kitchen-danger', words: 'text-kitchen-danger' },
};
type Tone = keyof typeof TONES;
type Props = { number: number; label: string; status: string; tone: Tone; edge: Tone; items: readonly ItemDaCozinha[]; cover?: ReactNode; message: string | null; footer: ReactNode; titleRef: Ref<HTMLHeadingElement>; footerRef: Ref<HTMLDivElement> };

/**
 * An order for who is at the grill, to be read from two meters: the big number, what it is, how long it waits and each item with what to take away and what to add.
 * The ready notes come from the register of the product as they are said, such as "sem cebola", and only the ones that take something away are in terracotta.
 * `cover` takes the place of the items, whose room stays, so the card keeps its size. It is always apart from the `footer`, which has the main button.
 */
export function KitchenCard({ number, label, status, tone, edge, items, cover, message, footer, titleRef, footerRef }: Props) {
  const id = useId();
  return (
    <article aria-labelledby={id} className={`flex min-w-0 flex-1 flex-col rounded-lg border bg-kitchen-surface p-lg ${TONES[edge].edge}`}>
      <header className="flex items-center gap-md border-b border-kitchen-border pb-md">
        <h2 id={id} ref={titleRef} tabIndex={-1} aria-describedby={`${id}s`} className="t-kitchen-number outline-none"><span className="sr-only">Pedido </span>{number}</h2>
        <div className="min-w-0 t-kitchen-note wrap-anywhere">
          <p className="text-kitchen-muted">{label}</p>
          <p id={`${id}s`} className={TONES[tone].words}>{status}</p>
        </div>
      </header>
      <div className="relative my-md min-h-touch-lg flex-1">
        <ul className={`grid gap-lg ${cover ? 'invisible' : ''}`}>
          {items.map(({ nome, unidades, remocoes, adicionais, observacao }, i) => (
            <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-md t-kitchen-item wrap-anywhere">
              <span className="min-w-touch t-number-lg">{unidades}x</span>
              <div>
                <p>{nome}</p>
                <div className="t-kitchen-note">
                  {remocoes.map((nota) => <p key={nota} className={/^sem\b/i.test(nota) ? 'text-kitchen-danger' : ''}>{nota}</p>)}
                  {adicionais.map((nota) => <p key={nota} className="text-kitchen-ready">mais {nota}</p>)}
                  {observacao && <p>“{observacao}”</p>}
                </div>
              </div>
            </li>
          ))}
        </ul>
        {cover && <div className="absolute inset-x-0 top-0 grid">{cover}</div>}
      </div>
      {message && <p role="alert" className="pb-md t-kitchen-note text-kitchen-danger">{message}</p>}
      <div ref={footerRef} className="grid h-touch-lg items-center">{footer}</div>
    </article>
  );
}
