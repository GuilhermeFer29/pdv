import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'receive' | 'secondary' | 'option' | 'danger';

// Height, padding, type and colors of each button-* component of DESIGN.md. `option` is the secondary one with the height that "Pagamento" asks for: a form of payment, never green.
const VARIANTS: Record<Variant, string> = {
  primary: 'h-touch px-md t-button bg-primary text-on-primary active:bg-primary-pressed',
  receive: 'h-touch-lg px-lg t-button-lg bg-primary text-on-primary active:bg-primary-pressed',
  secondary: 'h-touch px-md t-button border border-field-border bg-surface text-text active:bg-highlight',
  option: 'h-touch-lg px-md t-button border border-field-border bg-surface text-text active:bg-highlight',
  danger: 'h-touch px-md t-button bg-danger text-on-danger active:bg-danger-pressed',
};

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> & { variant?: Variant };

export function Button({ variant = 'secondary', type = 'button', ...rest }: Props) {
  return <button type={type} className={`inline-flex min-w-touch items-center justify-center rounded-md disabled:opacity-50 ${VARIANTS[variant]}`} {...rest} />;
}
