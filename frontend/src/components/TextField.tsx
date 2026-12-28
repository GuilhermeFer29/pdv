import { useId, type InputHTMLAttributes } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'id'> & { label: string; error?: string };

/** The label is always visible above the field and the error is written below it. */
export function TextField({ label, error, ...rest }: Props) {
  const id = useId();
  const errorId = `${id}-erro`;
  return (
    <div className="grid gap-xs">
      <label htmlFor={id} className="t-label">{label}</label>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        className={`h-touch w-full rounded-sm border bg-surface px-md t-body text-text placeholder:text-text-muted ${error ? 'border-danger-pressed' : 'border-field-border'}`}
        {...rest}
      />
      {error && <p id={errorId} role="alert" className="t-label text-danger-pressed">{error}</p>}
    </div>
  );
}
