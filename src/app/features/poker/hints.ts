/** The three hints of the first run. One at a time, and each only until it was done once. */
import type { PokerHints } from '../../game/modes/poker/types';

export type Hint = keyof PokerHints;

export const HINTS: Readonly<Record<Hint, string>> = {
  star: 'Tap the star: it finds your best hand.',
  swap: 'Not good enough? Swap up to 3 cards.',
  buy: 'Buy the card that says "Fits your deck".',
};
