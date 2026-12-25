/** Cards and hands for the specs of Dex Poker. */
import traitFile from '../../../../../public/data/traits.json';
import { parseTraits, type Trait } from '../../../core/api/trait-index';
import type { HandCtx, PokerState } from './types';

export const TRAITS = parseTraits(traitFile);

/** The species with this National Dex number. */
export const dex = (id: number): Trait => TRAITS[id - 1]!;

let family = 0;

/**
 * An invented card with 32 chips that shares nothing with other ones: no egg group, a family of its
 * own, and a color, type and shape that no combo knows. Name only what a test is about.
 */
export function card(over: Partial<Trait> & { readonly chips?: number } = {}): Trait {
  const { chips = 32, ...rest } = over;
  return {
    ...dex(132),
    id: 0,
    name: 'card',
    types: [],
    color: '-',
    shape: '-',
    eggGroups: ['no-eggs'],
    chain: --family,
    evolvesFrom: null,
    height: 5,
    weight: 500,
    stats: [chips * 10, 0, 0, 0, 0, 0],
    ...rest,
  };
}

/** So many cards of the same kind. */
export const cards = (n: number, over: Parameters<typeof card>[0] = {}): Trait[] =>
  Array.from({ length: n }, () => card(over));

/** A hand in the middle of a normal round in which all four features count. */
export const ctx = (over: Partial<HandCtx> = {}): HandCtx => ({
  round: 4,
  boss: null,
  charms: [],
  eggs: 0,
  first: false,
  last: false,
  prev: null,
  streak: 0,
  ...over,
});

/** A run before its first round is dealt. */
export const run = (over: Partial<PokerState> = {}): PokerState => ({
  gen: 1,
  rev: 0,
  deckId: 'meadow',
  stake: 1,
  pool: 0,
  round: 1,
  cleared: 0,
  phase: 'play',
  won: false,
  quit: false,
  deck: Array.from({ length: 32 }, (_, i) => i + 1),
  draw: [],
  hand: [],
  used: [],
  again: 0,
  hands: 0,
  swaps: 0,
  score: 0,
  prev: null,
  streak: 0,
  charms: [],
  eggs: 0,
  money: 4,
  shop: null,
  last: null,
  bestHand: 0,
  book: '0'.repeat(55),
  ...over,
});
