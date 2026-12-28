import type { ReactNode } from 'react';

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-surface p-xl t-body text-text">
      {title && <h2 className="mb-lg t-section">{title}</h2>}
      {children}
    </section>
  );
}
