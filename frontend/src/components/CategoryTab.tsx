type Props = { name: string; label: string; active: boolean; onSelect: () => void };

/**
 * One category of the product list, in a single line. Like an option of the order type, it is a radio of HTML that covers its label:
 * the tabs with the same `name`, inside an element with `role="radiogroup"` and a label, are one group for the arrow keys and a screen reader says which one is chosen.
 */
export function CategoryTab({ name, label, active, onSelect }: Props) {
  return (
    <label className={`relative inline-flex h-touch min-w-touch shrink-0 items-center justify-center whitespace-nowrap rounded-full px-lg t-button ${active ? 'bg-highlight text-primary' : 'bg-surface text-text active:bg-highlight'}`}>
      <input type="radio" name={name} checked={active} onChange={onSelect} className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full border border-border checked:border-primary" />
      {label}
    </label>
  );
}
