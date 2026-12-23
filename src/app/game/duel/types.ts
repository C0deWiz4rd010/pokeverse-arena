import type { SideIndex } from '../engine';

/** Everyone fights at this level, whatever the team says. */
export const DUEL_LEVEL = 50;

export const TEAM_SIZES = [3, 6] as const;
export type TeamSize = (typeof TEAM_SIZES)[number];

export interface DuelRules {
  readonly size: TeamSize;
  readonly tera: boolean;
}

export const DEFAULT_RULES: DuelRules = { size: 3, tera: true };

/** Matches won since the players sat down, by side. */
export type Wins = readonly [number, number];

export type Pair<T> = readonly [T, T];

/** A copy of `pair` with one side changed. */
export function withSide<T>(pair: Pair<T>, side: SideIndex, value: T): [T, T] {
  return side === 0 ? [value, pair[1]] : [pair[0], value];
}
