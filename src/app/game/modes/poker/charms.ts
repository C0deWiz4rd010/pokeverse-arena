/**
 * The 24 charms and their numbers (`docs/poker-contract.md`, section 2.5). Only a table: what a
 * charm does to a hand is decided in `score.ts`, what it does to a round in `deck.ts`.
 */
import type { Trait } from '../../../core/api/trait-index';
import { familyOf } from '../species';
import type { Feature } from './types';

export type Rarity = 'common' | 'uncommon' | 'rare';

export interface Charm {
  readonly rarity: Rarity;
  /** Open from this many rounds won in all runs together. */
  readonly open: number;
  /** Its one number: chips, percent, swaps, cards or Marks. */
  readonly n: number;
  /** The cards that get {@link n} more chips. */
  readonly chips?: (mon: Trait, traits: readonly Trait[]) => boolean;
  /** The feature whose bonus counts {@link n} percent. */
  readonly bonus?: Feature;
}

/** The King's Rock looks for a card with this many chips of its own. */
export const KING_CHIPS = 52;
/** The Metronome never pays more than this, percent. */
export const METRONOME_MOST = 75;
/** What the Life Orb costs in every round. */
export const LIFE_ORB_SWAPS = 1;

const canEvolve = (mon: Trait, traits: readonly Trait[]): boolean =>
  familyOf(traits, mon.id).some((other) => other.evolvesFrom === mon.id);

/** Never reorder: the order of the offers is drawn from this list. */
export const CHARMS = {
  /** Below 10 kg. */
  'float-stone': { rarity: 'common', open: 0, n: 8, chips: (mon) => mon.weight < 100 },
  /** 100 kg or more. */
  'iron-ball': { rarity: 'common', open: 0, n: 15, chips: (mon) => mon.weight >= 1000 },
  eviolite: { rarity: 'common', open: 0, n: 6, chips: canEvolve },
  'muscle-band': { rarity: 'common', open: 0, n: 4, chips: () => true },
  /** A species without family. */
  everstone: {
    rarity: 'common',
    open: 0,
    n: 15,
    chips: (mon, traits) => familyOf(traits, mon.id).length === 1,
  },
  'silk-scarf': { rarity: 'common', open: 0, n: 7, chips: (mon) => mon.types.length === 1 },
  /** Evolved and fully grown. */
  'macho-brace': {
    rarity: 'common',
    open: 15,
    n: 10,
    chips: (mon, traits) => mon.evolvesFrom !== null && !canEvolve(mon, traits),
  },
  'prism-scale': { rarity: 'uncommon', open: 0, n: 150, bonus: 'color' },
  'expert-belt': { rarity: 'uncommon', open: 0, n: 150, bonus: 'type' },
  'metal-powder': { rarity: 'uncommon', open: 5, n: 175, bonus: 'shape' },
  'oval-stone': { rarity: 'uncommon', open: 30, n: 200, bonus: 'egg' },
  /** So many more bonuses count. */
  'scope-lens': { rarity: 'uncommon', open: 60, n: 1 },
  /** Two played cards of one family: every biggest group counts so many cards more. */
  'soothe-bell': { rarity: 'uncommon', open: 40, n: 1 },
  /** Luck for five cards that all belong to a counting group. */
  'binding-band': { rarity: 'uncommon', open: 55, n: 15 },
  /** Luck for the first hand of a round. */
  'quick-claw': { rarity: 'uncommon', open: 0, n: 50 },
  /** Luck for the last hand of a round. */
  'focus-sash': { rarity: 'uncommon', open: 0, n: 80 },
  /** Luck for every hand, but see {@link LIFE_ORB_SWAPS}. */
  'life-orb': { rarity: 'uncommon', open: 35, n: 25 },
  /** Luck per hand in a row with the same best feature. */
  metronome: { rarity: 'uncommon', open: 50, n: 25 },
  /** Luck for a hand with a strong card, see {@link KING_CHIPS}. */
  'kings-rock': { rarity: 'uncommon', open: 20, n: 30 },
  /** Luck per round won with it. */
  'lucky-egg': { rarity: 'rare', open: 65, n: 2 },
  /** More Marks per won round. */
  'amulet-coin': { rarity: 'common', open: 0, n: 2 },
  /** More swaps per round. */
  leftovers: { rarity: 'common', open: 0, n: 2 },
  /** So many cards may be swapped at once. */
  'big-root': { rarity: 'common', open: 0, n: 5 },
  /** Evolving costs only so many Marks. */
  'exp-share': { rarity: 'uncommon', open: 0, n: 1 },
} as const satisfies Record<string, Charm>;

export type CharmId = keyof typeof CHARMS;

export const CHARM_IDS = Object.keys(CHARMS) as readonly CharmId[];

/** One charm with its optional parts, which the exact type of the table hides. */
export const charmOf = (id: CharmId): Charm => CHARMS[id];

/** The charms the shop may offer after so many rounds won, in the order of the table. */
export const openCharms = (rounds: number): CharmId[] =>
  CHARM_IDS.filter((id) => CHARMS[id].open <= rounds);
