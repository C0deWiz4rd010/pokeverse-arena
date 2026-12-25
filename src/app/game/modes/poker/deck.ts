/** Dealing and drawing. A card is a slot, its position in the deck, so twins stay two cards. */
import type { Trait } from '../../../core/api/trait-index';
import { streamRng } from '../../../core/utils/rng';
import { awake, bossAt, bossOf } from './bosses';
import { LIFE_ORB_SWAPS, charmOf } from './charms';
import { groupsIn } from './combo';
import { FEATURES, type BossId, type CharmId, type Feature, type PokerState } from './types';

export const HAND_SIZE = 8;
const HANDS = 4;
const SWAPS = 3;
const SWAP_CARDS = 3;

/** The place of a card in `hand` that was played or given away; {@link refill} fills it. */
export const GAP = -1;

/** The hands of a round. */
export const handsOf = (boss: BossId | null): number =>
  Math.min(HANDS, (boss && bossOf(boss).hands) ?? HANDS);

/** The swaps of a round: first the charms, then the limit of the boss. */
export function swapsOf(charms: readonly CharmId[], boss: BossId | null): number {
  const works = awake(charms, boss);
  const more = works.includes('leftovers') ? charmOf('leftovers').n : 0;
  const less = works.includes('life-orb') ? LIFE_ORB_SWAPS : 0;
  const swaps = Math.max(0, SWAPS + more - less);
  return Math.min(swaps, (boss && bossOf(boss).swaps) ?? swaps);
}

/** How many cards one swap may change. */
export const swapSizeOf = (charms: readonly CharmId[], boss: BossId | null): number =>
  awake(charms, boss).includes('big-root') ? charmOf('big-root').n : SWAP_CARDS;

/**
 * Start the round `state.round`. The deck is always shuffled from its own order, so how the last
 * round was played never changes the cards of this one.
 */
export function dealRound(seed: string, state: PokerState): PokerState {
  const { deck, round, deckId, charms } = state;
  const boss = bossAt(seed, deckId, round);
  const pile = streamRng(seed, 'deck', round).shuffle(deck.map((_, slot) => slot));
  return {
    ...state,
    phase: 'play',
    hand: pile.slice(0, HAND_SIZE),
    draw: pile.slice(HAND_SIZE),
    used: [],
    again: 0,
    hands: handsOf(boss),
    swaps: swapsOf(charms, boss),
    score: 0,
    prev: null,
    streak: 0,
    shop: null,
  };
}

/**
 * Fill every {@link GAP} of the hand in place from the pile. When the pile is empty, all used cards
 * become a new one, also those just played: the caller puts them into `used` first.
 */
export function refill(seed: string, state: PokerState): PokerState {
  let { draw, used, again } = state;
  const hand: number[] = [];
  for (const slot of state.hand) {
    if (slot !== GAP) {
      hand.push(slot);
      continue;
    }
    if (!draw.length) {
      draw = streamRng(seed, 'again', `${state.round}.${again}`).shuffle(used);
      used = [];
      again += 1;
    }
    const [next, ...rest] = draw;
    // Cannot happen with the 20 cards a deck always has; then the hand just gets smaller.
    if (next === undefined) continue;
    hand.push(next);
    draw = rest;
  }
  return { ...state, hand, draw, used, again };
}

/** The most frequent word per feature in a deck of species ids: what the deck is built around. */
export function focusOf(
  deck: readonly number[],
  traits: readonly Trait[],
): Readonly<Record<Feature, string | null>> {
  const focus: Record<Feature, string | null> = { color: null, type: null, shape: null, egg: null };
  const most: Record<Feature, number> = { color: 0, type: 0, shape: 0, egg: 0 };
  const mons = deck.flatMap((id) => traits[id - 1] ?? []);
  for (const { feature, word, at } of groupsIn(mons, FEATURES)) {
    if (at.length <= most[feature]) continue;
    most[feature] = at.length;
    focus[feature] = word;
  }
  return focus;
}
