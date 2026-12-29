import { useEffect, useRef, useState, type ReactNode, type SubmitEvent } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { Notice } from './Notice';

type Props = {
  title: string;
  saveLabel: string;
  open: boolean;
  /** Something was typed and not saved, so closing asks first. */
  changed: boolean;
  /** How many times the person tried to save. At each one the focus goes to the first field with an error. */
  attempts: number;
  sending: boolean;
  /** Why it was not saved, when no field can say it. */
  error: string | null;
  onSave: () => void;
  onClose: () => void;
  children: ReactNode;
};

/**
 * A window that saves a record. The first field takes the focus and Enter saves, as in every form of HTML. What went wrong and the save button stay in view below the fields.
 * Closing it with something not saved asks first, in the window itself. While it is sending it does not close: whoever closed it would not know what came of it.
 */
export function FormDialog({ title, saveLabel, open, changed, attempts, sending, error, onSave, onClose, children }: Props) {
  const ref = useRef<HTMLFormElement>(null);
  // How many times the person asked to close: each one gives the focus to the question again.
  const [asked, setAsked] = useState(0);
  useEffect(() => { if (open) ref.current?.querySelector<HTMLElement>('input, button')?.focus(); }, [open, asked]);
  useEffect(() => { ref.current?.querySelector<HTMLElement>('input[aria-invalid="true"], [aria-invalid="true"] input')?.focus(); }, [attempts]);

  const close = () => { setAsked(0); onClose(); };
  const askToClose = () => {
    if (!open || sending) return;
    if (changed) setAsked(asked + 1);
    else close();
  };
  const save = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave();
  };
  return (
    <Dialog title={title} open={open} onClose={askToClose}>
      {/* A field that takes the focus stops above the foot, which is about as high as the space of `queue-bar`. */}
      <form ref={ref} noValidate onSubmit={save} className="grid min-w-0 gap-lg [&_input]:scroll-mb-queue-bar">
        {asked > 0 ? (
          <>
            <p role="alert">O que você digitou ainda não foi salvo. Quer fechar assim mesmo?</p>
            <div className="flex flex-wrap justify-end gap-sm">
              <Button onClick={() => setAsked(0)}>Continuar editando</Button>
              <Button variant="danger" onClick={close}>Fechar sem salvar</Button>
            </div>
          </>
        ) : (
          <>
            {children}
            <div className="sticky -bottom-xl -mx-xl -mb-xl grid gap-md border-t border-border bg-surface px-xl py-md">
              <Notice tone="failure" message={error} />
              {/* Not `disabled`: that would take the focus from whoever uses the keyboard. */}
              <div className="flex justify-end"><Button type="submit" variant="primary" aria-disabled={sending}>{sending ? 'Salvando…' : saveLabel}</Button></div>
            </div>
          </>
        )}
      </form>
    </Dialog>
  );
}
