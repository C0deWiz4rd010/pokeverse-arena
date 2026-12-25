/** What a run costs and risks: ranks, equipment, camp and the scare. All tuning numbers are here. */
import { streamRng } from '../../../core/utils/rng';
import type { Rank, SafariState } from './types';

export const START_STEPS = 30;
const START_BAIT = 4;
/** A scare costs this many steps on top of its own. */
export const SCARE_STEPS = 2;
const CAMP_STEPS = 2;
/** Unrest in per mille that a bait adds, on every rank. */
export const BAIT_UNREST = 20;

export interface RankRules {
  readonly balls: number;
  /** Unrest in per mille that a meeting adds. */
  readonly unrest: number;
  /** Chance in percent that a Pokémon flees after a miss. */
  readonly flee: number;
}

export const RANKS: Readonly<Record<Rank, RankRules>> = {
  1: { balls: 20, unrest: 20, flee: 0 },
  2: { balls: 18, unrest: 20, flee: 0 },
  3: { balls: 18, unrest: 25, flee: 0 },
  4: { balls: 16, unrest: 25, flee: 10 },
  5: { balls: 15, unrest: 25, flee: 20 },
};

/** The equipment in the order it is earned; level `n` has the first `n` of them. */
export const KIT = ['ball', 'look', 'bait', 'shortcut', 'ball2', 'look2'] as const;
export type KitItem = (typeof KIT)[number];

export const hasItem = (kit: number, item: KitItem): boolean => KIT.indexOf(item) < kit;

/** What a run starts with. */
export function loadout(rank: Rank, kit: number): Pick<SafariState, 'balls' | 'bait' | 'looks'> {
  const count = (...items: KitItem[]) => items.filter((item) => hasItem(kit, item)).length;
  return {
    balls: RANKS[rank].balls + count('ball', 'ball2'),
    bait: START_BAIT + count('bait'),
    looks: count('look', 'look2'),
  };
}

/** Steps the next camp costs. */
export const campCost = (state: Pick<SafariState, 'kit' | 'camps'>): number =>
  state.camps === 0 && hasItem(state.kit, 'shortcut') ? 1 : CAMP_STEPS;

/** The last stretch gets a banner. Balls count too, because they often run out before the steps. */
export const isFinalStretch = (state: Pick<SafariState, 'steps' | 'balls'>): boolean =>
  state.steps <= 5 || state.balls <= 4;

/** Whether step `n` scares the player back to camp. */
export const isScared = (seed: string, n: number, unrest: number): boolean =>
  streamRng(seed, 'risk', n).int(1, 1000) <= unrest;
