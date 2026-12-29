/**
 * A bar of 8 px whose full part takes the text color given in `className`, with its width. What it shows is always written next to it, so a screen reader skips it.
 * Each browser has its own name for the parts of a <progress>.
 */
export function Bar({ value, max, className }: { value: number; max: number; className: string }) {
  return <progress aria-hidden="true" max={max} value={value} className={`h-sm appearance-none overflow-hidden rounded-full bg-border [&::-moz-progress-bar]:bg-current [&::-webkit-progress-bar]:bg-border [&::-webkit-progress-value]:bg-current ${className}`} />;
}
