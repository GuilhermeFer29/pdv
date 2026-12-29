import { Badge } from './Badge';

// The tone of the badge and the word of each state of an order in the queue. In DESIGN.md, ready is full green and late is yellow.
export const STATUSES = { preparing: ['ok', 'Preparando'], late: ['late', 'Atrasado'], ready: ['ready', 'Pronto'] } as const;

type Props = { number: number; label: string; minutes: number; status: keyof typeof STATUSES; onOpen: () => void };

/**
 * One order of the queue: number, the name of the customer or, without one, the order type (`label`), whole minutes waiting and the state in a badge. A touch opens the order.
 * On a tablet only the number and the state are on the screen. A screen reader says it all, in this same order, after the word "Pedido", which the eye does not need.
 */
export function QueueCard({ number, label, minutes, status, onOpen }: Props) {
  const [tone, word] = STATUSES[status];
  return (
    // 72 px is the height of `queue-card` in DESIGN.md, with no class in the theme. DESIGN.md gives the card no width: it follows the content up to the width of the order panel in the theme, and past it the label is cut on the screen, while a screen reader still says it whole.
    <button type="button" onClick={onOpen} className="flex h-[72px] max-w-order-panel shrink-0 items-center gap-md rounded-md border border-border bg-surface p-md text-left t-number text-text active:bg-highlight">
      <span><span className="sr-only">Pedido </span>{number}</span>
      <span className="grid max-xl:sr-only">
        <span className="truncate t-label text-text-muted">{label}</span>
        <span>{minutes} min</span>
      </span>
      <Badge tone={tone}>{word}</Badge>
    </button>
  );
}
