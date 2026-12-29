// One drawing for each item of the menu, made of lines in a square of 24.
const PATHS = {
  venda: 'M2 3h3l2 12h11l2-9H5.5M9 20h.01M17 20h.01',
  fila: 'M5 5h14M5 12h14M5 19h9',
  estoque: 'M3 8l9-5 9 5v9l-9 5-9-5zM3 8l9 5 9-5M12 13v9',
  clientes: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21c1-5 4-7 8-7s7 2 8 7',
  caixa: 'M5 7h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2M3 12h18M8 16h3',
  cozinha: 'M7 14a4 4 0 1 1 1-8 4.5 4.5 0 0 1 8 0 4 4 0 1 1 1 8v6H7zM7 17h10',
  produtos: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  loja: 'M4 9l1-5h14l1 5M5 9v11h14V9M9 20v-6h6v6',
  relatorios: 'M5 20V10M12 20V4M19 20v-7',
  sair: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
} as const;

export type IconName = keyof typeof PATHS;

/** A simple drawing in the color of the text around it. It always stands next to its word, so a screen reader skips it. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-xl shrink-0">
      <path d={PATHS[name]} />
    </svg>
  );
}
