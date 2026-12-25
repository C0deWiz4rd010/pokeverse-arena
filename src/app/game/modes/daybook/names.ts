export { englishName, familyOf } from '../species';

/**
 * Lower case without accents, with a plain apostrophe. Keeps the length of the text, so positions
 * found in the folded text cut the original.
 */
export function fold(text: string): string {
  return Array.from(text, (c) => {
    if (c === '’') return "'";
    return c.length > 1 ? c : c.normalize('NFD').charAt(0).toLowerCase();
  }).join('');
}
