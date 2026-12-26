/**
 * What the trainer profile counts of Dex Poker. The profile is part of the start of the app, so this
 * file knows nothing but the save.
 */
import { asCount, isRecord, type Guard } from '../../../core/storage/guards';

export const POKER_META_KEY = 'modes:poker:meta';

export interface PokerFacts {
  /** One color has made a combo of five. */
  readonly five: boolean;
  /** Runs won with a deck whose cards all share a type. */
  readonly pure: number;
  /** Most points in one hand. */
  readonly bestHand: number;
}

export const NO_POKER_FACTS: PokerFacts = { five: false, pure: 0, bestHand: 0 };

/** A whole combo book (see book.ts) with a five among its first ten words, which are the colors. */
const FIVE = /^(?=.{0,9}5)[0345]{55}$/;

/**
 * Read them from the stored progress; what is damaged counts as nothing, like in `asPokerMeta`: an
 * achievement stays for good.
 */
export const asPokerFacts: Guard<PokerFacts> = (v) => {
  if (!isRecord(v) || v['v'] !== 1) return undefined;
  const { book, pure, bestHand } = v;
  return {
    five: typeof book === 'string' && FIVE.test(book),
    pure: asCount(pure) ?? 0,
    bestHand: asCount(bestHand) ?? 0,
  };
};
