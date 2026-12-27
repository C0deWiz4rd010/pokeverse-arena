/** What rooms give and what things cost (`docs/rift-contract.md`, section 7). */
import { zoneOf } from './rooms';
import type { RoomSpec } from './types';

/** Sparks, which end with the run. */
export const PRICES = { card: 30, heal: 20, reroll: 10 } as const;
/** Percent of the maximum HP. */
export const SHOP_HEAL_PCT = 30;
export const REST_HEAL_PCT = 35;

export interface Reward {
  readonly sparks: number;
  /** Rift shards per zone. */
  readonly shards: readonly [number, number, number];
}

/**
 * The bosses give more and more, and the first one little: with 10, 15 and 20 it paid best to end
 * every run after room 5 and begin the next one (`rewards.spec.ts`).
 */
export const REWARDS: Readonly<Record<RoomSpec['kind'], Reward>> = {
  fight: { sparks: 10, shards: [2, 2, 2] },
  elite: { sparks: 20, shards: [4, 4, 4] },
  boss: { sparks: 30, shards: [5, 15, 25] },
};
/** Sparks for a wrong answer; the right one leads to an offer. */
export const RIDDLE_SPARKS = 10;
/** Sparks to start with per level of the comfort. */
export const COMFORT_SPARKS = 10;

/** What this fight gives, for its door and for its end. */
export function rewardOf(
  kind: RoomSpec['kind'],
  room: number,
): { readonly sparks: number; readonly shards: number } {
  const { sparks, shards } = REWARDS[kind];
  return { sparks, shards: shards[zoneOf(room)] };
}
