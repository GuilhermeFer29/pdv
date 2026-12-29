import { useEffect, useRef, type ReactNode } from 'react';
import { focarTitulo } from '../cadastro';
import type { Envio } from '../envio';
import { Dialog } from './Dialog';
import { Notice } from './Notice';

type Props = { title: string; open: boolean; step?: string; sent: Envio; onClose: () => void; children: ReactNode };

/**
 * A window that sends money. While it sends, nothing in it answers and it does not close. When the answer is lost it only offers to send the same thing again. What the API refused stays above the content, which is as it was.
 * The focus goes to the content itself, or to its field with an error, at each new `step` and each time something comes of a send: a barcode reader, which presses Enter wherever the focus is, never presses a button by accident. For the same reason, an Enter held down counts once.
 * Whoever closes it gives the focus back to what opened it or, if that is gone, to the title of the screen. The content only exists while the window is open.
 */
export function MoneyDialog({ title, open, step, sent: { enviando, recusa, duvida, repetir }, onClose, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const [content, focused] = [ref.current!, document.activeElement];
    if (open) (content.querySelector<HTMLElement>('[aria-invalid="true"]') ?? content).focus();
    else if (focused === document.body || content.contains(focused)) focarTitulo();
  }, [open, step, enviando, duvida]);
  return (
    <Dialog wide title={title} open={open} onClose={() => { if (open && !enviando) onClose(); }}>
      <div ref={ref} tabIndex={-1} onKeyDownCapture={(event) => { if (event.key === 'Enter' && event.repeat) event.preventDefault(); }} className="grid min-w-0 gap-lg outline-none">
        <Notice tone="failure" message={recusa} />
        <Notice tone="warning" message={duvida} action={repetir && !enviando ? { label: 'Tentar de novo', onClick: repetir } : undefined} />
        <div hidden={duvida !== null} inert={enviando || duvida !== null} className="grid gap-lg">{open && children}</div>
        {/* Its line is always there, so the window does not jump at each send. */}
        <p role="status" className="-mb-lg min-h-xl">{enviando && 'Enviando…'}</p>
      </div>
    </Dialog>
  );
}
