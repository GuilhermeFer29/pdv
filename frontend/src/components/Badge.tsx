import type { ReactNode } from 'react';

type Tone = 'ok' | 'ready' | 'late' | 'low' | 'out' | 'neutral';

// The colors of each badge-* component of DESIGN.md. `neutral` is not there: it takes the colors of `page-muted` and of the divider.
// Every tone has a border, in its own color, so all badges have the same size.
const TONES: Record<Tone, string> = {
  ok: 'border-highlight bg-highlight text-primary',
  ready: 'border-primary bg-primary text-on-primary',
  late: 'border-warning bg-warning text-on-warning',
  low: 'border-warning-soft bg-warning-soft text-on-warning-soft',
  out: 'border-danger-soft bg-danger-soft text-on-danger-soft',
  neutral: 'border-border bg-background text-text-muted',
};

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full border p-sm t-label ${TONES[tone]}`}>{children}</span>;
}
