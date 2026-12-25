/** Who comes and who is caught. Every roll has its own stream, so no choice shifts later luck. */
import { streamRng } from '../../../core/utils/rng';
import type { Meeting, Spot } from './types';

/** In percent. Nothing is ever certain. */
export const MAX_CHANCE = 90;
const BAIT_BONUS = 15;

/** Who waits at step `n` on a way (`spots` must not be empty). */
export function meetAt(
  seed: string,
  n: number,
  spots: readonly Spot[],
): Pick<Meeting, 'id' | 'level'> {
  const rng = streamRng(seed, 'meet', n);
  let roll = rng.int(
    1,
    spots.reduce((sum, [, weight]) => sum + weight, 0),
  );
  const [id, , min, max] = spots.find(([, weight]) => (roll -= weight) <= 0)!;
  return { id, level: rng.int(min, max) };
}

/** Chance of a ball in percent, for a species with capture rate `c` (3–255). */
export const catchChance = (c: number, baited: boolean): number =>
  Math.min(MAX_CHANCE, 25 + Math.floor((c * 65) / 255) + (baited ? BAIT_BONUS : 0));

/** Whether ball `t` (0 = the first) of the meeting at step `n` catches. */
export const isCaught = (seed: string, n: number, t: number, chance: number): boolean =>
  streamRng(seed, 'throw', `${n}.${t}`).int(1, 100) <= chance;

/** Whether the Pokémon flees after that ball missed; `flee` in percent. */
export const flees = (seed: string, n: number, t: number, flee: number): boolean =>
  flee > 0 && streamRng(seed, 'flee', `${n}.${t}`).int(1, 100) <= flee;
