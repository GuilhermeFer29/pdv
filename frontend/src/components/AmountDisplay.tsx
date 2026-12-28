import { formatarDinheiro } from '../formato';

type Props = { label: string; cents: number };

/** A value in evidence, such as what was received or the change: the label above and the value below it, at the right like every value. The measures are those of `amount-display` in DESIGN.md. */
export function AmountDisplay({ label, cents }: Props) {
  return (
    <div className="rounded-md bg-background p-lg text-text">
      <p className="t-label text-text-muted">{label}</p>
      <p className="text-right t-number-xl">{formatarDinheiro(cents)}</p>
    </div>
  );
}
