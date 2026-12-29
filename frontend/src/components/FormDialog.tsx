import { useEffect, useRef, useState, type ReactNode } from 'react';
import { focarTitulo } from '../cadastro';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { Notice } from './Notice';

type Props = { title: string; saveLabel?: string; enterSaves?: boolean; open: boolean; changed: boolean; attempts: number; sending: boolean; error: string | null; doubt?: string | null; onSave: () => void; onClose: () => void; children: ReactNode };

/**
 * A window that saves a record. The first field takes the focus and Enter saves, as in every form of HTML, unless `enterSaves` is false: that is for a window used with a barcode reader,
 * which types the numbers and presses Enter wherever the focus is, and would save the code inside the name. The buttons still answer to Enter. What went wrong and no field can say (`error`) stays in view below the fields, with the save button.
 * At each one of the `attempts` to save, the focus goes to the first field with an error. Closing it with something `changed` and not saved asks first, in the window itself.
 * When it closes, the focus goes back to what opened it or, if that is gone, to the title of the screen.
 * Without a `saveLabel` there is nothing to save yet, such as while the person chooses what to do. When nobody knows whether it was saved, `doubt` says so in the question, which cannot say that it was not.
 * While it is `sending` it does not close: whoever closed it would not know what came of it.
 */
export function FormDialog({ title, saveLabel, enterSaves = true, open, changed, attempts, sending, error, doubt, onSave, onClose, children }: Props) {
  const ref = useRef<HTMLFormElement>(null);
  const [asked, setAsked] = useState(0); // how many times the person asked to close: each one gives the focus to the question again
  useEffect(() => {
    const [form, focused] = [ref.current, document.activeElement];
    if (open) form?.querySelector<HTMLElement>('input, button')?.focus();
    else if (focused === document.body || form?.contains(focused)) focarTitulo();
  }, [open, asked]);
  useEffect(() => { ref.current?.querySelector<HTMLElement>('input[aria-invalid="true"], [aria-invalid="true"] input')?.focus(); }, [attempts]);

  const close = () => { setAsked(0); onClose(); };
  const askToClose = () => {
    if (!open || sending) return;
    if (changed) setAsked(asked + 1);
    else close();
  };
  return (
    <Dialog title={title} open={open} onClose={askToClose}>
      {/* What takes the focus stops above the foot, also when the foot has a long sentence: `order-panel` is higher than that. */}
      <form ref={ref} noValidate onSubmit={(event) => { event.preventDefault(); onSave(); }} className="grid min-w-0 gap-lg">
        {asked > 0 ? (
          <>
            <p role="alert">{doubt ?? 'O que você digitou ainda não foi salvo.'} Quer fechar assim mesmo?</p>
            <div className="flex flex-wrap justify-end gap-sm">
              <Button onClick={() => setAsked(0)}>Continuar editando</Button>
              <Button variant="danger" onClick={close}>{doubt ? 'Fechar assim mesmo' : 'Fechar sem salvar'}</Button>
            </div>
          </>
        ) : (
          <>
            <div onKeyDown={(event) => { if (!enterSaves && event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault(); }} className="grid gap-lg [&_:is(input,button)]:scroll-mb-order-panel">{children}</div>
            <div className={`sticky -bottom-xl -mx-xl -mb-xl gap-md ${saveLabel || error ? 'grid' : 'hidden'} border-t border-border bg-surface px-xl py-md`}>
              <Notice tone="failure" message={error} />
              {/* Not `disabled`: that would take the focus from whoever uses the keyboard. */}
              {saveLabel && <div className="flex justify-end"><Button type="submit" variant="primary" aria-disabled={sending}>{sending ? 'Salvando…' : saveLabel}</Button></div>}
            </div>
          </>
        )}
      </form>
    </Dialog>
  );
}
