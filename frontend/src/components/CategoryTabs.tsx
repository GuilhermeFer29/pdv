import { useEffect, useId, useRef } from 'react';
import { CategoryTab } from './CategoryTab';

type Props = { label: string; first: string; categories: readonly { id: number; nome: string }[]; value: number | null; onChange: (value: number | null) => void };

/**
 * The line of categories that filters a list, as the API sends them. It never breaks: what does not fit scrolls to the side, and the chosen tab is brought whole into view.
 * `first` is the word of the first tab, which is no category: "Todas" in a list of records, "Mais vendidos" in the sale. Its value is `null`, and the screen goes back to it when the chosen category leaves the list.
 */
export function CategoryTabs({ label, first, categories, value, onChange }: Props) {
  const name = useId();
  const ref = useRef<HTMLDivElement>(null);
  const listed = value === null || categories.some(({ id }) => id === value);
  useEffect(() => {
    const row = ref.current!;
    const chosen = row.querySelector(':checked');
    if (!chosen) return; // its category did not arrive yet
    const reveal = () => {
      const [seen, tab] = [row.getBoundingClientRect(), chosen.getBoundingClientRect()];
      const room = parseFloat(getComputedStyle(row).paddingLeft);
      row.scrollLeft += Math.min(tab.left - room - seen.left, Math.max(tab.right + room - seen.right, 0));
    };
    // It calls at once and again when the row or the chosen tab changes size: a turned tablet, the font that loads. Another category that arrives does not move whoever is looking at the rest of the row.
    const observer = new ResizeObserver(reveal);
    for (const box of [row, chosen]) observer.observe(box);
    return () => observer.disconnect();
  }, [value, listed]);
  return (
    // The room around the tabs is for the focus outline, which the scroll would cut. The negative margin keeps them in line with the rest of the screen.
    <div ref={ref} className="-m-sm overflow-x-auto p-sm">
      <div role="radiogroup" aria-label={label} className="flex w-max gap-sm">
        {[{ id: null, nome: first }, ...categories].map(({ id, nome }) => <CategoryTab key={id} name={name} label={nome} active={id === value} onSelect={() => onChange(id)} />)}
      </div>
    </div>
  );
}
