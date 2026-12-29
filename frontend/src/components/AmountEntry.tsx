import { useState, type ReactNode } from 'react';
import { AmountDisplay } from './AmountDisplay';
import { Button } from './Button';
import { Keypad } from './Keypad';

export type Question = { text: ReactNode; back: string; onBack: () => void; go: string; onGo: () => void };
type Props = { label: string; cents: number; shown?: number; onChange: (cents: number) => void; onEnter?: () => void; action?: ReactNode; question?: Question | null; children: ReactNode };

/**
 * A value being typed in a window: the keypad at one side and, at the other, the value and what is done with it. `shown` is for a value that did not come from the keypad: the next key starts over it.
 * `action`, below the keypad, may lead to a `question`. Then nothing moves: the question takes the place of the keypad, and the way back takes the place of `action`. What confirms is in the other column, so a second touch at the same point never confirms money. After going back the next key starts over.
 */
export function AmountEntry({ label, cents, shown = cents, onChange, onEnter, action, question, children }: Props) {
  const [over, setOver] = useState(false);
  return (
    <div className="grid items-start gap-lg sm:grid-cols-2">
      <div className="grid gap-lg">
        <div className="grid *:col-start-1 *:row-start-1">
          <div inert={Boolean(question)} className={question ? 'invisible' : ''}><Keypad cents={over ? 0 : cents} onChange={(next) => { setOver(false); onChange(next); }} onEnter={onEnter} /></div>
          {question && <div role="alert" className="grid content-start gap-md">{question.text}</div>}
        </div>
        {question ? <Button variant="option" onClick={() => { setOver(true); question.onBack(); }}>{question.back}</Button> : action}
      </div>
      <div className="grid gap-lg">
        <AmountDisplay label={label} cents={shown} />
        {question ? <Button variant="primary" onClick={question.onGo}>{question.go}</Button> : children}
      </div>
    </div>
  );
}
