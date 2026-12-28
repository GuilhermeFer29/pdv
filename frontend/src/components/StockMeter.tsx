import { formatarQuantidade } from '../formato';
import { Badge } from './Badge';

// The color of the bar in each state and, when there is something to say, the badge. The names of the states are those of `situacao` in the API.
const STATUSES = {
  ok: { bar: 'text-primary', badge: null },
  acabando: { bar: 'text-warning', badge: <Badge tone="low">Acabando</Badge> },
  esgotado: { bar: 'text-danger', badge: <Badge tone="out">Esgotado</Badge> },
} as const;
// DESIGN.md does not say when the bar is full: here it is at three times the minimum, so the minimum sits at one third.
const FULL_IN_MINIMUMS = 3;
// The least the bar shows. Without it a sold-out product would have an empty bar, with no color at all.
const LEAST_SHARE = 1 / 12;

type Props = { balanceThousandths: number; minimumThousandths: number; unit: string; status: keyof typeof STATUSES | 'sem_contagem' };

/**
 * How much there is of a product: a bar, the quantity and, when it is running low or sold out, the word. The state comes ready from the API: nothing here compares the balance with the minimum.
 * A screen reader hears the quantity and the word, and skips the bar, which says the same.
 * A product that never had a stock movement is not controlled (`sem_contagem`): it has no amount to show, so only the words say it.
 */
export function StockMeter({ balanceThousandths, minimumThousandths, unit, status }: Props) {
  if (status === 'sem_contagem') return <Badge tone="neutral">Sem contagem</Badge>;
  const { bar, badge } = STATUSES[status];
  const full = Math.max(minimumThousandths * FULL_IN_MINIMUMS, 1);
  return (
    <div className="flex items-center gap-md">
      {/* The part of the bar that is full takes the text color of the element. Each browser has its own name for the parts of a <progress>. DESIGN.md gives the bar no width: it takes the 96 px that the theme has for `queue-bar`. */}
      <progress aria-hidden="true" max={full} value={Math.max(balanceThousandths, full * LEAST_SHARE)} className={`h-sm w-queue-bar shrink-0 appearance-none overflow-hidden rounded-full bg-border [&::-moz-progress-bar]:bg-current [&::-webkit-progress-bar]:bg-border [&::-webkit-progress-value]:bg-current ${bar}`} />
      {/* Room for the ten characters of "100,000 kg", so the quantities of a list end at the same place. */}
      <span className="min-w-[10ch] text-right t-number">{formatarQuantidade(balanceThousandths, unit)}</span>
      {badge}
    </div>
  );
}
