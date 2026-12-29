import { useId } from 'react';

type Props<Value extends string | number> = { label: string; options: readonly { value: Value; label: string }[]; value: Value | null; onChange: (value: Value) => void; onAgain?: () => void; error?: string };

/**
 * One choice among a few written options, in a form. `null` is no choice yet. The label is always visible above and the error is written below, as in TextField.
 * Each option is a radio of HTML that covers its own label and draws its border, so the arrow keys walk through them. The chosen one is pine, as in SegmentedControl, and only it has the dot. A touch on it changes nothing, and calls `onAgain`.
 */
export function ChoiceField<Value extends string | number>({ label, options, value, onChange, onAgain, error }: Props<Value>) {
  const name = useId();
  const errorId = `${name}-erro`;
  return (
    // A <fieldset> alone is a "group", which cannot be invalid for a screen reader; a "radiogroup" can.
    <fieldset role="radiogroup" aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} className="min-w-0">
      <legend className="pb-xs t-label">{label}</legend>
      <div className="flex flex-wrap gap-sm">
        {options.map((option) => {
          const chosen = option.value === value;
          return (
            <label key={option.value} className={`relative inline-flex min-h-touch min-w-touch items-center gap-sm rounded-md px-lg py-sm t-button wrap-anywhere ${chosen ? 'bg-text text-surface' : 'bg-surface text-text active:bg-highlight'}`}>
              <input type="radio" name={name} checked={chosen} onChange={() => onChange(option.value)} onClick={chosen ? onAgain : undefined} className={`absolute inset-0 size-full cursor-pointer appearance-none rounded-md border checked:border-text ${error ? 'border-danger-pressed' : 'border-field-border'}`} />
              <span aria-hidden="true" className="grid size-lg shrink-0 place-items-center rounded-full border border-current">{chosen && <span className="size-sm rounded-full bg-current" />}</span>
              {option.label}
            </label>
          );
        })}
      </div>
      {error && <p id={errorId} role="alert" className="pt-xs t-label text-danger-pressed">{error}</p>}
    </fieldset>
  );
}
