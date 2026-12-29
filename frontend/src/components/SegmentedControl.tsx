import { useId } from 'react';

type Props<Value extends string> = { label: string; options: readonly { value: Value; label: string }[]; value: Value; onChange: (value: Value) => void };

/**
 * One choice among a few, such as the order type. Each option is a radio of HTML that covers its own label and draws its border,
 * so the arrow keys walk through the options and a screen reader says which one is chosen.
 * The chosen option is pine, `segmented-option-active` of DESIGN.md: it is a state, not an action, and must not compete with the green.
 */
export function SegmentedControl<Value extends string>({ label, options, value, onChange }: Props<Value>) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-sm">
      {options.map((option) => (
        <label key={option.value} className={`relative inline-flex h-touch min-w-touch items-center justify-center rounded-md px-lg t-button ${option.value === value ? 'bg-text text-surface' : 'bg-surface text-text active:bg-highlight'}`}>
          <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} className="absolute inset-0 size-full cursor-pointer appearance-none rounded-md border border-border checked:border-text" />
          {option.label}
        </label>
      ))}
    </div>
  );
}
