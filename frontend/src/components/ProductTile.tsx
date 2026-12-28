import { formatarDinheiro } from '../formato';
import { Badge } from './Badge';

// The word of each stock badge. The tone of the badge has the same name as the stock.
const STOCK_BADGES = { low: 'Acabando', out: 'Esgotado' } as const;

type Props = { name: string; priceCents: number; stock?: 'ok' | keyof typeof STOCK_BADGES; onAdd: () => void; onSoldOutTouch?: () => void };

/**
 * A product to touch and add to the order: the name in up to two lines and the price below, always inside the tile.
 * Sold out, the name and the price fade and the badge says why. The touch never adds: it goes to `onSoldOutTouch`, so the screen can explain. The tile still takes the focus, so a screen reader finds it and says it is off.
 */
export function ProductTile({ name, priceCents, stock = 'ok', onAdd, onSoldOutTouch }: Props) {
  const soldOut = stock === 'out';
  const faded = soldOut ? 'opacity-50' : '';
  return (
    // 104 px is the height of `product-tile` in DESIGN.md. The theme has no class for it.
    <button type="button" aria-disabled={soldOut || undefined} onClick={soldOut ? onSoldOutTouch : onAdd} className={`flex h-[104px] flex-col justify-between rounded-md border border-border bg-surface p-md text-left t-item text-text ${soldOut ? 'cursor-not-allowed' : 'active:bg-highlight'}`}>
      <span className={`line-clamp-2 wrap-anywhere ${faded}`}>{name}</span>
      <span className="flex items-center gap-sm">
        <span className={`t-number ${faded}`}>{formatarDinheiro(priceCents)}</span>
        {/* The badge is taller than the price. Its padding hangs outside the row, so the price sits at the same height in every tile. */}
        {stock !== 'ok' && <span className="-my-sm flex"><Badge tone={stock}>{STOCK_BADGES[stock]}</Badge></span>}
      </span>
    </button>
  );
}
