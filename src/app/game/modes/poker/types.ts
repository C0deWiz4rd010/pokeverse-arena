/** Dex Poker: every Pokémon is a card. Shared words and shapes of the mode (`docs/poker-contract.md`). */
import { POKEMON_TYPES } from '../../../core/utils/type-chart';
import type { BossId } from './bosses';
import type { CharmId } from './charms';

export type { BossId, CharmId };

/** What cards can have in common. The order decides between two equal bonuses. */
export const FEATURES = ['color', 'type', 'shape', 'egg'] as const;
export type Feature = (typeof FEATURES)[number];

/**
 * The words of each feature, as slugs of `traits.json`. Append only, never reorder: every tie, the
 * focus of a deck and the digits of the saved combo book follow this order. `no-eggs` and `ditto`
 * are missing on purpose, because they never make a combo.
 */
export const WORDS: Readonly<Record<Feature, readonly string[]>> = {
  color: ['green', 'red', 'blue', 'white', 'brown', 'yellow', 'purple', 'pink', 'gray', 'black'],
  type: POKEMON_TYPES,
  shape: [
    'quadruped',
    'upright',
    'armor',
    'squiggle',
    'bug-wings',
    'wings',
    'humanoid',
    'legs',
    'blob',
    'heads',
    'tentacles',
    'arms',
    'fish',
    'ball',
  ],
  egg: [
    'monster',
    'plant',
    'dragon',
    'water1',
    'bug',
    'flying',
    'ground',
    'fairy',
    'humanshape',
    'water3',
    'mineral',
    'indeterminate',
    'water2',
  ],
};

export type DeckId = 'meadow' | 'tide' | 'ember' | 'grove' | 'sky' | 'dusk';

/** Cards that share a word. */
export interface Group {
  readonly feature: Feature;
  /** Slug. */
  readonly word: string;
  /** Positions in the list of cards that was looked at, lowest first. */
  readonly at: readonly number[];
}

/** A combo that pays in a hand. */
export interface Combo {
  readonly feature: Feature;
  readonly word: string;
  /** 3 to 5, with the card the Soothe Bell adds. */
  readonly size: number;
  /** Percent, after charms and Tunnel Vision. */
  readonly bonus: number;
}

export interface HandScore {
  readonly points: number;
  /** Of all played cards, after charms and boss rule. */
  readonly chips: number;
  /** Percent: the sum of the counted bonuses, halved by Echo if the feature repeats. */
  readonly combo: number;
  /** Percent of all charms together. */
  readonly luck: number;
  /** Best first. */
  readonly counted: readonly Combo[];
  readonly best: Feature | null;
  /** The charms behind {@link luck}. */
  readonly luckBy: readonly { readonly charm: CharmId; readonly pct: number }[];
}

/** Everything besides the cards that decides what a hand is worth. */
export interface HandCtx {
  readonly round: number;
  readonly boss: BossId | null;
  /** Oldest first. */
  readonly charms: readonly CharmId[];
  /** Rounds won with the Lucky Egg. */
  readonly eggs: number;
  /** The first and the last hand of the round. */
  readonly first: boolean;
  readonly last: boolean;
  /** Best feature of the hand before in this round, and how many hands in a row had it. */
  readonly prev: Feature | null;
  readonly streak: number;
}

export interface Shop {
  readonly roll: number;
  /** Species ids; null = bought. */
  readonly cards: readonly (number | null)[];
  readonly charms: readonly (CharmId | null)[];
  readonly evolved: boolean;
  readonly released: boolean;
}

export interface PokerState {
  readonly gen: 1;
  /** Grows with every accepted action. */
  readonly rev: number;
  readonly deckId: DeckId;
  readonly stake: number;
  /** Rounds won in all runs when this one started: decides the open charms. Daily: 999,999. */
  readonly pool: number;
  readonly round: number;
  /** Rounds won in this run. */
  readonly cleared: number;
  readonly phase: 'play' | 'shop' | 'end';
  readonly won: boolean;
  readonly quit: boolean;
  /** Species ids. `draw`, `hand` and `used` hold positions of this list, so twins stay two cards. */
  readonly deck: readonly number[];
  readonly draw: readonly number[];
  readonly hand: readonly number[];
  readonly used: readonly number[];
  /** New piles shuffled in this round. */
  readonly again: number;
  /** Hands and swaps left. */
  readonly hands: number;
  readonly swaps: number;
  readonly score: number;
  readonly prev: Feature | null;
  readonly streak: number;
  readonly charms: readonly CharmId[];
  readonly eggs: number;
  readonly money: number;
  readonly shop: Shop | null;
  /** The hand played last, as species ids. */
  readonly last: { readonly ids: readonly number[]; readonly points: number } | null;
  readonly bestHand: number;
  /** One digit 0, 3, 4 or 5 per word of {@link WORDS}: the biggest combo counted in this run. */
  readonly book: string;
}

export type PokerAction =
  /** `at` = positions in the hand. */
  | { readonly t: 'play' | 'swap'; readonly at: readonly number[] }
  | { readonly t: 'card'; readonly i: number }
  | { readonly t: 'charm'; readonly i: number; readonly over: number | null }
  | { readonly t: 'sell'; readonly i: number }
  | { readonly t: 'evolve'; readonly slot: number; readonly to: number }
  | { readonly t: 'release'; readonly slots: readonly number[] }
  | { readonly t: 'reroll' | 'next' | 'quit' };

/** What the three first hints are about, and whether it was done once: then its hint is over. */
export interface PokerHints {
  /** Seed of the last run in which the best hand was looked for; null = never. */
  readonly star: string | null;
  readonly swap: boolean;
  /** The card that fits the deck was bought. */
  readonly buy: boolean;
}

/** What stays between runs. */
export interface PokerMeta {
  readonly v: 1;
  /** Seed of the run that was counted last, so none counts twice. */
  readonly settled: string | null;
  readonly runs: number;
  readonly wins: number;
  readonly rounds: number;
  readonly bestHand: number;
  /** Wins with a deck whose cards all share a type. */
  readonly pure: number;
  /** Highest open stake per deck. */
  readonly stake: Readonly<Record<DeckId, number>>;
  /** The stake chosen last per deck, never above the open one. */
  readonly pick: Readonly<Record<DeckId, number>>;
  readonly book: string;
  readonly hints: PokerHints;
}
