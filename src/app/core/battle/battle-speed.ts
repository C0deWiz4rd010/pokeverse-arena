import { safeGet, safeSet } from '../storage/safe-storage';

/** How fast battles play: chosen in a battle or on the settings page, kept app-wide. */
const KEY = 'pv:battle:speed';

export const SPEEDS = [1, 2, 3] as const;
export type BattleSpeed = (typeof SPEEDS)[number];

export function readBattleSpeed(): BattleSpeed {
  const stored = Number(safeGet(KEY));
  return SPEEDS.find((s) => s === stored) ?? 1;
}

export function writeBattleSpeed(speed: BattleSpeed): void {
  safeSet(KEY, String(speed));
}
