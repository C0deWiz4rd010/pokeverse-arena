/** The combo book: one digit per word of `WORDS`, the size of the biggest combo with it so far. */
import { FEATURES, WORDS, type Combo } from './types';

const ENTRIES: readonly string[] = FEATURES.flatMap((feature) =>
  WORDS[feature].map((word) => `${feature} ${word}`),
);

export const EMPTY_BOOK = '0'.repeat(ENTRIES.length);

/** 0 = never counted, else 3 to 5 cards. */
export const isBook = (raw: unknown): raw is string =>
  typeof raw === 'string' && raw.length === ENTRIES.length && /^[0345]*$/.test(raw);

/** The bigger number of every entry. */
export const mergeBooks = (a: string, b: string): string =>
  Array.from(a, (digit, i) => (digit > b[i]! ? digit : b[i]!)).join('');

/** Write the combos that counted in a hand into the book. */
export function noteCombos(book: string, counted: readonly Combo[]): string {
  const digits = [...book];
  for (const { feature, word, size } of counted) {
    const i = ENTRIES.indexOf(`${feature} ${word}`);
    if (size > Number(digits[i])) digits[i] = `${size}`;
  }
  return digits.join('');
}
