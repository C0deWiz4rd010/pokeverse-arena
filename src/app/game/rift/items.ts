/** The eight items of a run and their numbers (`docs/rift-contract.md`, section 6). */
import type { ItemId } from './types';

/** So many can be held at once, each only once. */
export const ITEM_CAP = 4;

/** The one number of an item. */
export const ITEM_VALUES: Readonly<Record<ItemId, number>> = {
  /** More damage, percent; attack 4 costs 1 HP, never the last one. */
  'life-orb': 30,
  /** Every {@link LEFTOVERS_EVERY} ticks this much of your maximum HP comes back, percent. */
  leftovers: 1,
  /** Critical hits are so many percent as likely. */
  'scope-lens': 500,
  /** Once per room a hit that would knock you out leaves so many HP. */
  'focus-sash': 1,
  /** Shorter cooldowns, percent. */
  'quick-claw': 10,
  /** Larger attacks, percent. */
  'wide-lens': 20,
  /** For so much damage you get back 1 HP, within the limit of all drains. */
  'shell-bell': 600,
  /** More damage per repetition of the same attack, percent, at most {@link METRONOME_MOST} times. */
  metronome: 18,
};

export const METRONOME_MOST = 5;
/** Ticks between two bites of the Leftovers. */
export const LEFTOVERS_EVERY = 600;

export const ITEM_IDS = Object.keys(ITEM_VALUES) as readonly ItemId[];
