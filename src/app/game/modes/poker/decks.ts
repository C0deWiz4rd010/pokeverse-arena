/**
 * The six starter decks (`docs/poker-contract.md`, section 2.8): fixed lists of 32 species, found by
 * the simulation. A changed list needs a new simulation; a running game keeps its own copy. A deck
 * whose best 20 cards already share too much is best left alone, and then the shop has nothing to
 * sell: `node tools/poker-sim.mjs --table cards` looks for that.
 */
import type { DeckId } from './types';

export interface Deck {
  /** Open from this many rounds won in all runs together. */
  readonly open: number;
  /** National Dex numbers. */
  readonly species: readonly number[];
}

// prettier-ignore
export const DECKS: Readonly<Record<DeckId, Deck>> = {
  meadow: {
    open: 0,
    species: [
      12, 20, 64, 72, 105, 118, 133, 155, 161, 162, 209, 263, 287, 307, 311, 315,
      355, 361, 399, 415, 506, 519, 599, 622, 661, 667, 679, 728, 734, 739, 854, 928,
    ],
  },
  tide: {
    open: 0,
    species: [
      4, 7, 8, 35, 43, 60, 61, 92, 102, 200, 287, 307, 331, 363, 364, 434,
      524, 529, 535, 610, 613, 659, 667, 694, 728, 729, 731, 739, 742, 782, 835, 909,
    ],
  },
  ember: {
    open: 10,
    species: [
      21, 37, 51, 58, 77, 100, 109, 140, 163, 302, 304, 322, 325, 328, 339, 374,
      387, 446, 479, 498, 511, 554, 627, 633, 653, 690, 725, 726, 850, 909, 926, 950,
    ],
  },
  grove: {
    open: 25,
    species: [
      1, 2, 50, 53, 77, 104, 113, 138, 175, 179, 188, 195, 200, 216, 255, 278,
      304, 361, 425, 433, 495, 496, 509, 574, 653, 810, 811, 816, 856, 885, 907, 951,
    ],
  },
  sky: {
    open: 45,
    species: [
      16, 17, 21, 22, 35, 53, 66, 83, 95, 161, 163, 202, 302, 341, 349, 353,
      363, 393, 396, 397, 412, 451, 570, 622, 650, 659, 702, 722, 813, 854, 926, 935,
    ],
  },
  dusk: {
    open: 70,
    species: [
      23, 24, 50, 64, 88, 92, 93, 105, 109, 118, 148, 158, 172, 202, 204, 231,
      246, 265, 296, 312, 316, 331, 351, 355, 406, 422, 425, 434, 451, 572, 661, 714,
    ],
  },
};

/** Append only, never reorder: the deck of a day follows this order. */
export const DECK_IDS = Object.keys(DECKS) as readonly DeckId[];

const DAY_MS = 86_400_000;

/** The deck of the daily run of `day` ("2027-02-01"): one after the other. */
export const dailyDeck = (day: string): DeckId =>
  DECK_IDS[Math.floor(Date.parse(day) / DAY_MS) % DECK_IDS.length]!;

/** The decks one may choose after so many rounds won. */
export const openDecks = (rounds: number): DeckId[] =>
  DECK_IDS.filter((id) => DECKS[id].open <= rounds);
