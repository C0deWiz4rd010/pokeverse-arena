/**
 * Wild-catch probability — a simplified, fun-tuned take on the classic capture
 * formula: lower foe HP, a status condition, and a better ball all raise odds.
 * Pure; the RNG is injected so battles stay reproducible.
 */
import type { SeededRng } from '../../core/utils/rng';
import type { StatusCondition } from '../engine';

export type RpgBallId =
  | 'poke-ball'
  | 'great-ball'
  | 'ultra-ball'
  | 'premier-ball'
  | 'quick-ball'
  | 'dusk-ball'
  | 'net-ball';

export const BALL_MULT: Record<RpgBallId, number> = {
  'poke-ball': 1,
  'great-ball': 1.5,
  'ultra-ball': 2,
  // the special balls are plain unless their condition holds (see `ballBonus`)
  'premier-ball': 1,
  'quick-ball': 1,
  'dusk-ball': 1,
  'net-ball': 1,
};

const STATUS_BONUS: Partial<Record<StatusCondition, number>> = {
  sleep: 2,
  freeze: 2,
  paralysis: 1.5,
  burn: 1.5,
  poison: 1.5,
  toxic: 1.5,
};

/** Default species capture rate when an encounter doesn't specify one. */
export const DEFAULT_CATCH_RATE = 120;

/**
 * Catch probability 0–1.
 * @param catchRate species capture rate, 1 (legendary) – 255 (trivial)
 * @param hpPct     foe's remaining HP fraction, 0–1
 */
export function catchChance(
  catchRate: number,
  hpPct: number,
  status: StatusCondition,
  ball: RpgBallId,
): number {
  const rate = Math.max(1, Math.min(255, catchRate));
  const hp = Math.max(0.01, Math.min(1, hpPct));
  const ballMult = BALL_MULT[ball];
  const statusMult = STATUS_BONUS[status] ?? 1;
  // (3 - 2·hp) gives 1 at full HP and ~3 near zero; scaled by rate/255.
  const a = ((3 - 2 * hp) / 3) * (rate / 255) * ballMult * statusMult;
  return Math.max(0.02, Math.min(0.98, a));
}

/** Most wobbles a ball makes before it clicks shut or bursts open. */
export const MAX_SHAKES = 3;

export interface CatchRoll {
  readonly caught: boolean;
  /** Wobbles to show: a catch wobbles fully; the closer a miss was, the more it wobbles. */
  readonly shakes: number;
}

/** One ball, one draw from the stream: the same draw decides the result and the wobbles. */
export function rollCatch(
  catchRate: number,
  hpPct: number,
  status: StatusCondition,
  ball: RpgBallId,
  rng: SeededRng,
): CatchRoll {
  const chance = catchChance(catchRate, hpPct, status, ball);
  const roll = rng.next();
  if (roll < chance) return { caught: true, shakes: MAX_SHAKES };
  const closeness = 1 - (roll - chance) / (1 - chance);
  return { caught: false, shakes: Math.max(0, Math.min(MAX_SHAKES, Math.floor(closeness * (MAX_SHAKES + 1)))) };
}

export function attemptCatch(
  catchRate: number,
  hpPct: number,
  status: StatusCondition,
  ball: RpgBallId,
  rng: SeededRng,
): boolean {
  return rollCatch(catchRate, hpPct, status, ball, rng).caught;
}
