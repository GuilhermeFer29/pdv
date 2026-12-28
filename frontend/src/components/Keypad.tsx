import type { KeyboardEvent } from 'react';

// R$ 999.999,99, the largest value the keypad hands over.
const MAX_CENTS = 99_999_999;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0'] as const;
// Colors, type, corner and height of `keypad-key` in DESIGN.md, with the line that divides blocks around it.
const KEY = 'flex h-touch-lg min-w-touch items-center justify-center rounded-md border border-border bg-surface t-number-lg text-text active:bg-highlight';

type Props = { cents: number; onChange: (cents: number) => void };

/**
 * Types a value by joining digits into whole cents: 5, 1, 0, 0 is R$ 51,00. Whoever uses it keeps the value and receives the new one.
 * A key that would pass the limit types nothing: "00" types both zeros or none. On an empty value, a zero and the erase key leave it empty, never below zero.
 * With the focus inside it, the digits and the Backspace of the computer keyboard do the same as the keys.
 */
export function Keypad({ cents, onChange }: Props) {
  // Whole numbers only: a key moves the value one place for each digit it has, and erasing takes the last digit away before dividing.
  const type = (key: string) => {
    const next = cents * 10 ** key.length + Number(key);
    if (next <= MAX_CENTS) onChange(next);
  };
  const erase = () => onChange((cents - (cents % 10)) / 10);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Backspace') erase();
    else if (/^\d$/.test(event.key)) type(event.key);
  };
  return (
    <div role="group" aria-label="Teclado numérico" onKeyDown={onKeyDown} className="grid grid-cols-3 gap-sm">
      {KEYS.map((key) => <button key={key} type="button" onClick={() => type(key)} className={KEY}>{key}</button>)}
      <button type="button" aria-label="Apagar o último algarismo" onClick={erase} className={KEY}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-2xl">
          <path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7zm3 4 6 6m0-6-6 6" />
        </svg>
      </button>
    </div>
  );
}
