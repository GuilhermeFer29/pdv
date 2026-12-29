import { createContext, useContext, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useBlocker } from 'react-router-dom';
import { Button } from './Button';

/** Where the content of a window writes that something typed would be lost. */
export const Typed = createContext<RefObject<boolean>>({ current: false });

/** Goes inside a window, wherever what is typed lives, and says whether leaving now would lose it. */
export function Filled({ when }: { when: boolean }) {
  const typed = useContext(Typed);
  useLayoutEffect(() => { typed.current = when; return () => { typed.current = false; }; }, [when, typed]);
  return null;
}

/**
 * Asks before the back button or a reload loses what was typed. It is on the page only while its window is open: the router holds one at a time.
 * The back button is asked about in the window itself, and the focus goes back to where it was. A reload, or leaving the site, is asked by the browser, with its own words. An ended session is not asked about: what was typed waits for the person.
 */
export function LeaveGuard({ typed }: { typed: RefObject<boolean> }) {
  const { state, proceed, reset } = useBlocker(({ historyAction }) => typed.current && historyAction === 'POP');
  const stay = useRef<HTMLDivElement>(null);
  const asking = state === 'blocked';
  useEffect(() => {
    const ask = (event: BeforeUnloadEvent) => { if (typed.current) event.preventDefault(); };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [typed]);
  useLayoutEffect(() => {
    if (!asking) return;
    const before = document.activeElement as HTMLElement | null;
    stay.current?.querySelector('button')?.focus();
    return () => before?.focus();
  }, [asking]);
  if (!asking) return null;
  return (
    <div ref={stay} className="grid gap-md rounded-md bg-warning-soft p-md text-on-warning-soft">
      <p role="alert">O que você digitou ainda não foi salvo. Quer sair desta tela assim mesmo?</p>
      <div className="flex flex-wrap justify-end gap-sm">
        <Button onClick={reset}>Continuar editando</Button>
        <Button variant="danger" onClick={proceed}>Sair sem salvar</Button>
      </div>
    </div>
  );
}
