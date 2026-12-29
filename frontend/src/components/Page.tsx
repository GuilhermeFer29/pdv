import { useId, type ComponentProps, type ReactNode } from 'react';
import { Notice } from './Notice';

type Props = { title: string; actions?: ReactNode; footer?: ReactNode; search?: ReactNode; notice?: ComponentProps<typeof Notice> | null; loading?: boolean; failure?: { message: string; onRetry: () => void }; children: ReactNode };

// The column of "Estrutura da venda" in DESIGN.md. The theme has no class for it.
const COLUMN = 'mx-auto max-w-[960px]';

/**
 * The mold of a screen of records: the title with the buttons of the top (`actions`), the content and the main action in the `footer`.
 * Without the data only the title is there, with what is happening: the buttons and the footer act on the data, so they wait for it. `loading` wins over a `failure` from before.
 * The `search` that chooses the data stays: whoever is typing in it does not lose it while they come or when they fail.
 * What the screen has to say, such as that a product was saved, goes in `notice`, never in the content. It stands still above the footer, so it is seen from anywhere in a long form, and its region is always there, so a screen reader follows it also while the data is fetched again.
 * The title can take the focus, so the screen gives it when it opens or when what had it goes away. It answers no key and no touch, so it has no outline.
 * It fills the height of whatever is around it and the width that the menu leaves. Only the part above the footer scrolls, so the footer never covers the content, and both keep the room of the scroll bar, so their columns are in line.
 */
export function Page({ title, actions, footer, search, notice, loading = false, failure, children }: Props) {
  const titleId = useId();
  const ready = !loading && !failure;
  return (
    <section aria-labelledby={titleId} className="flex h-full w-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto p-xl [scrollbar-gutter:stable]">
        <div className={`grid grid-cols-1 gap-xl ${COLUMN}`}>
          <header className="flex min-h-touch flex-wrap items-center justify-between gap-md">
            <h1 id={titleId} tabIndex={-1} className="min-w-0 outline-none t-title wrap-anywhere">{title}</h1>
            {ready && actions && <div className="flex flex-wrap gap-sm">{actions}</div>}
          </header>
          {search}
          <p role="status" className="empty:absolute">{loading && 'Carregando…'}</p>
          {!loading && failure && <Notice tone="failure" message={failure.message} action={{ label: 'Tentar de novo', onClick: failure.onRetry }} />}
          {ready && children}
        </div>
      </div>
      <div className="overflow-hidden px-xl [scrollbar-gutter:stable]"><div className={`${COLUMN} ${notice?.message ? 'py-md' : ''}`}><Notice tone="success" message={null} {...notice} /></div></div>
      {ready && footer && <footer className="overflow-hidden border-t border-border bg-surface px-xl py-md [scrollbar-gutter:stable]"><div className={`flex flex-wrap justify-end gap-sm ${COLUMN}`}>{footer}</div></footer>}
    </section>
  );
}
