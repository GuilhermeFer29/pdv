import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { LeaveGuard, Typed } from './LeaveGuard';

type Props = { title: string; wide?: boolean; open: boolean; onClose: () => void; children: ReactNode; actions?: ReactNode };

/**
 * A window over the screen: title, content and actions. It is the <dialog> of HTML opened as a modal, so the browser itself keeps the focus and the touch inside it,
 * closes it with Esc and gives the focus back to whoever opened it. `onClose` is called once each time it closes: by Esc, by the close button or because `open` became false.
 * Around it and over the screen behind it goes the text color of the theme, with the transparency of "Elevation & Depth" in DESIGN.md. Never open one over another.
 * With something typed in it that would be lost (`Filled`), it asks before the back button or a reload.
 * `open` decides: whoever keeps it true after `onClose`, such as while a payment is being sent, gets the window back. Keep the piece on the screen and change `open`, so the focus always goes back.
 */
export function Dialog({ title, wide = false, open, onClose, children, actions }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Esc closes the window before anyone is asked, so each closing makes the effect compare it with `open` again.
  const [closings, setClosings] = useState(0);
  const typed = useRef(false);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open === open) return;
    if (open) dialog.showModal();
    else dialog.close();
  }, [open, closings]);
  return (
    // DESIGN.md gives the window no width: it takes the width of the order panel, from the theme, and the browser keeps it inside a small screen.
    <dialog ref={ref} aria-labelledby={titleId} onClose={() => { onClose(); setClosings((before) => before + 1); }} className={`m-auto ${wide ? 'w-[calc(2*var(--spacing-order-panel))]' : 'w-order-panel'} gap-lg rounded-lg bg-surface p-xl t-body text-text shadow-[0_8px_32px] shadow-text/18 backdrop:bg-text/40 open:grid`}>
      <div className="flex items-start gap-lg">
        <h2 id={titleId} className="flex-1 t-title wrap-anywhere">{title}</h2>
        <Button onClick={() => ref.current?.close()}>Fechar</Button>
      </div>
      {open && <LeaveGuard typed={typed} />}
      <Typed value={typed}>{children}</Typed>
      {actions && <div className="flex flex-wrap justify-end gap-sm">{actions}</div>}
    </dialog>
  );
}
