import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { focarTitulo } from '../cadastro';
import type { Envio } from '../envio';
import { Dialog } from './Dialog';
import { Notice } from './Notice';

type Props = { title: string; open: boolean; step?: string; sent: Envio; onClose: () => void; children: ReactNode };

/**
 * A window that sends money. While it sends, nothing in it answers and it does not close. When the answer is lost it only offers to send the same thing again. What the API refused stays above the content, which is as it was. The line that says it is sending is always there, so the window does not jump.
 * After each touch in a button, each new `step` and each send, the focus goes to the keypad, where the digits type and Enter finishes, or to the content itself. So a barcode reader, which presses Enter wherever the focus is, never presses a button by accident, and no digit is lost: the focus is there as soon as the step is on the screen. An Enter held down counts once, and a new step takes no touch in its first instants.
 * Whoever closes it gives the focus back to what opened it or, if that is gone, to the title of the screen. The content only exists while the window is open.
 */
export function MoneyDialog({ title, open, step, sent: { enviando, recusa, duvida, repetir }, onClose, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [settled, setSettled] = useState(true);
  const focus = (what: string) => (ref.current?.querySelector<HTMLElement>(`${what}:not([inert] *)`) ?? ref.current)?.focus();
  const place = () => {
    const [content, focused] = [ref.current, document.activeElement];
    if (open) focus(content?.querySelector('[aria-invalid="true"]') ? '[aria-invalid="true"]' : '[role="group"]');
    else if (focused === document.body || content?.contains(focused)) focarTitulo();
  };
  useEffect(place, [open]); // after the browser has opened or closed the window
  useLayoutEffect(place, [step, enviando, duvida]);
  useLayoutEffect(() => { setSettled(false); const timer = setTimeout(() => setSettled(true), 300); return () => clearTimeout(timer); }, [open, step]); // until then a second touch was meant for what was there before
  return (
    <Dialog wide title={title} open={open} onClose={() => { if (open && !enviando) onClose(); }}>
      <div ref={ref} tabIndex={-1} className="grid min-w-0 gap-lg outline-none"
        onClick={({ target }) => { if ((target as Element).closest('button')) focus('[role="group"]'); }} onKeyDownCapture={(event) => { if (event.key === 'Enter' && event.repeat) { event.preventDefault(); event.stopPropagation(); } }}>
        <Notice tone="failure" message={recusa} />
        <Notice tone="warning" message={duvida} action={repetir && !enviando ? { label: 'Tentar de novo', onClick: repetir } : undefined} />
        <div hidden={duvida !== null} inert={enviando || duvida !== null} className={`grid gap-lg ${settled ? '' : 'pointer-events-none'}`}>{open && children}</div>
        <p role="status" className="-mb-lg min-h-xl">{enviando && 'Enviando…'}</p>
      </div>
    </Dialog>
  );
}
