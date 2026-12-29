import type { ReactNode } from 'react';

/** A line above every screen. DESIGN.md has no banner: it has the colors of the soft highlight and the letter of a label. It has a row of its own (`banner` in app.css), so it covers nothing and the screen below only gets shorter. */
export const Banner = ({ children }: { children: ReactNode }) => <p role="note" className="banner bg-highlight px-lg py-sm text-center t-label text-text">{children}</p>;
