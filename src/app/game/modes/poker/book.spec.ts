import { EMPTY_BOOK, isBook, mergeBooks, noteCombos } from './book';
import { FEATURES, WORDS, type Combo } from './types';

const combo = (feature: Combo['feature'], word: string, size: number): Combo => ({
  feature,
  word,
  size,
  bonus: 0,
});

describe('the combo book', () => {
  it('has a place of its own for each of the 55 words', () => {
    expect(EMPTY_BOOK).toHaveLength(55);
    const books = FEATURES.flatMap((feature) =>
      WORDS[feature].map((word) => noteCombos(EMPTY_BOOK, [combo(feature, word, 3)])),
    );
    expect(new Set(books).size).toBe(55);
    // Colors first, in the order of the words; "bug" and "flying" are types and egg groups.
    expect(books[0]).toBe('3' + '0'.repeat(54));
    expect(books[54]).toBe('0'.repeat(54) + '3');
  });

  it('keeps the biggest size of a word', () => {
    const four = noteCombos(EMPTY_BOOK, [combo('color', 'red', 4), combo('type', 'fire', 3)]);
    expect(four.slice(0, 12)).toBe('040000000003');
    expect(noteCombos(four, [combo('color', 'red', 3)])).toBe(four);
    expect(noteCombos(four, [combo('color', 'red', 5)])[1]).toBe('5');
    expect(noteCombos(four, [])).toBe(four);
  });

  it('merges two books entry by entry', () => {
    const rest = '0'.repeat(51);
    expect(mergeBooks(`0354${rest}`, `4305${rest}`)).toBe(`4355${rest}`);
  });

  it('knows a damaged one', () => {
    expect(isBook(EMPTY_BOOK)).toBe(true);
    for (const bad of [null, 0, '', '0'.repeat(54), '0'.repeat(56), '1' + '0'.repeat(54)])
      expect(isBook(bad)).toBe(false);
  });
});
