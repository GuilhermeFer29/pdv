import { Button } from './Button';

// DESIGN.md has no notice: each tone has the soft colors of the badge of the same meaning and says its name.
const TONES = {
  success: { word: 'Deu certo.', colors: 'bg-highlight text-primary' },
  warning: { word: 'Atenção.', colors: 'bg-warning-soft text-on-warning-soft' },
  failure: { word: 'Não deu certo.', colors: 'bg-danger-soft text-on-danger-soft' },
} as const;

type Props = { tone: keyof typeof TONES; message: string | null; action?: { label: string; onClick: () => void }; onClose?: () => void };

/**
 * A notice in the page, which never goes away by itself. A screen reader reads it when it appears: a failure at once, the others when it finishes what it is saying.
 * For that, keep the piece on the screen and change `message`, which is `null` when there is no notice: a polite region (`status`) is only followed if it was there before the words. An `alert` is read when it arrives.
 * The same message twice in a row is only read again if it goes through `null` in between. Closing it takes away the button that had the focus, so in `onClose` the screen gives the focus to what comes next, such as the search field.
 */
export function Notice({ tone, message, action, onClose }: Props) {
  const { word, colors } = TONES[tone];
  const text = message && <><strong className="t-item">{word}</strong> {message}</>;
  const urgent = tone === 'failure';
  return (
    // Empty, it leaves the flow, so it takes no gap of the page.
    <div className={message ? `flex flex-wrap items-center gap-md rounded-md p-md t-body ${colors}` : 'absolute'}>
      <div className="min-w-0 flex-1 basis-order-panel wrap-anywhere">
        <p role="status">{!urgent && text}</p>
        {urgent && text && <p role="alert">{text}</p>}
      </div>
      {message && (action || onClose) && (
        <div className="flex flex-wrap gap-sm">
          {action && <Button onClick={action.onClick}>{action.label}</Button>}
          {onClose && <Button onClick={onClose}>Fechar aviso</Button>}
        </div>
      )}
    </div>
  );
}
