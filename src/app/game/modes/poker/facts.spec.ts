import { mergeBooks, noteCombos } from './book';
import { NO_POKER_FACTS, POKER_META_KEY, asPokerFacts } from './facts';
import * as meta from './meta';
import { FEATURES, WORDS } from './types';

const { EMPTY_META, asPokerMeta } = meta;

describe('what the profile reads of Dex Poker', () => {
  it('is a five of one color, pure wins and the best hand, also from an old save', () => {
    const book = noteCombos(EMPTY_META.book, [
      { feature: 'color', word: 'black', size: 5, bonus: 400 },
    ]);
    // As E3-3 wrote it, without the chosen stakes and the hints.
    const raw = { v: 1, settled: 'a', runs: 9, wins: 2, rounds: 80, bestHand: 5120, pure: 1, book };
    expect(asPokerFacts(raw)).toEqual({ five: true, pure: 1, bestHand: 5120 });
    expect(asPokerFacts(EMPTY_META)).toEqual(NO_POKER_FACTS);
    expect(meta.POKER_META_KEY).toBe(POKER_META_KEY);
  });

  // The file does not know the words, so their order and number are checked here.
  it('takes the five of a color only, for every word of the book', () => {
    for (const feature of FEATURES) {
      for (const word of WORDS[feature]) {
        const five = noteCombos(EMPTY_META.book, [{ feature, word, size: 5, bonus: 1 }]);
        const four = noteCombos(EMPTY_META.book, [{ feature, word, size: 4, bonus: 1 }]);
        expect(asPokerFacts({ v: 1, book: five })!.five, word).toBe(feature === 'color');
        expect(asPokerFacts({ v: 1, book: four })!.five, word).toBe(false);
        expect(mergeBooks(five, four)).toBe(five);
      }
    }
  });

  // An achievement stays for good, so a damaged save must not count more than the page does.
  it('counts a damaged save like the game itself', () => {
    for (const book of [7, '5', '5'.repeat(54), '5'.repeat(56), `9${'5'.repeat(54)}`, null]) {
      const raw = { v: 1, book, pure: -1, bestHand: '6000' };
      expect(asPokerFacts(raw), String(book)).toEqual(NO_POKER_FACTS);
      expect(asPokerMeta(raw)).toMatchObject({ book: EMPTY_META.book, pure: 0, bestHand: 0 });
    }
    for (const raw of [null, 'x', { v: 2, bestHand: 9000 }]) {
      expect(asPokerFacts(raw)).toBeUndefined();
    }
  });
});
