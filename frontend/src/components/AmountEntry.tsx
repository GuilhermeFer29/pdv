import type { ReactNode } from 'react';
import { AmountDisplay } from './AmountDisplay';
import { Keypad } from './Keypad';

type Props = { label: string; cents: number; shown?: number; onChange: (cents: number) => void; onEnter?: () => void; children: ReactNode };

/** A value being typed in a window, above its keypad, and at its side what is done with it. `shown` is for a value that did not come from the keypad: the next key starts over it. */
export function AmountEntry({ label, cents, shown = cents, onChange, onEnter, children }: Props) {
  return (
    <div className="grid items-start gap-lg sm:grid-cols-2">
      <div className="grid gap-lg">
        <AmountDisplay label={label} cents={shown} />
        <Keypad cents={cents} onChange={onChange} onEnter={onEnter} />
      </div>
      <div className="grid gap-lg">{children}</div>
    </div>
  );
}
