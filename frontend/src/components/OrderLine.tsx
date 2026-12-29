import { formatarDinheiro, formatarQuantidade } from '../formato';

type Props = { quantityThousandths: number; name: string; note?: string; totalCents: number; onOpen?: () => void };

/**
 * One item of the order: quantity, name, the note below the name and the value at the right. A touch opens the item. Without `onOpen` the line is only for reading: nothing in it takes a touch or the focus.
 * In the code the value comes after the note, so a screen reader says the line in the order a person would.
 */
export function OrderLine({ quantityThousandths, name, note, totalCents, onOpen }: Props) {
  const Line = onOpen ? 'button' : 'div';
  return (
    // 56 px is the height of `order-line` in DESIGN.md, and the theme has no class for it. A long name or note makes the line grow: their column shrinks as far as it must and even a word with no end breaks, so the value never leaves the line.
    <Line type={onOpen && 'button'} onClick={onOpen} className={`grid min-h-[56px] w-full grid-cols-[auto_minmax(0,1fr)_auto] content-center items-baseline gap-x-md border-b border-border bg-surface py-xs text-left t-item wrap-break-word text-text ${onOpen ? 'active:bg-highlight' : ''}`}>
      <span className="min-w-3xl t-number">{formatarQuantidade(quantityThousandths)}</span>
      <span>{name}</span>
      {note && <span className="col-start-2 t-label text-text-muted">{note}</span>}
      <span className="col-start-3 row-start-1 t-number">{formatarDinheiro(totalCents)}</span>
    </Line>
  );
}
