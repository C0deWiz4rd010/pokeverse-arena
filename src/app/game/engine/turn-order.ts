/** Who acts first: effective speed, priority brackets and the seeded tie break. */
import { abilityById } from './abilities';
import { sideSpeed } from './damage';
import { isStatusMove } from './move-checks';
import type { CoreHost } from './core-host';
import type { BattleMove, SideIndex } from './battle-types';

/** Speed after paralysis, Choice Scarf, Tailwind, weather-speed abilities and stages. */
export function effectiveSpeed(host: CoreHost, side: SideIndex): number {
  return sideSpeed(host.active(side), host.field, side);
}

/** Faster side first — or the slower one under Trick Room; a speed tie is a seeded coin flip. */
export function bySpeed(host: CoreHost): SideIndex[] {
  const a = effectiveSpeed(host, 0);
  const b = effectiveSpeed(host, 1);
  if (a === b) return host.rng.next() < 0.5 ? [0, 1] : [1, 0];
  const first0 = host.field.trickRoom > 0 ? a < b : a > b;
  return first0 ? [0, 1] : [1, 0];
}

/** True when Prankster lifts this move's priority (status moves only). */
export function pranksterBoosted(host: CoreHost, side: SideIndex, move: BattleMove): boolean {
  return abilityById(host.active(side).battler.ability)?.prankster === true && isStatusMove(move);
}

/** A move's priority bracket for a side (Prankster lifts status moves). */
export function priorityOf(host: CoreHost, side: SideIndex, move: BattleMove): number {
  return (move.priority ?? 0) + (pranksterBoosted(host, side, move) ? 1 : 0);
}

/** Order sides for a turn: priority, then adjusted speed, then a seeded coin flip. */
export function orderSides(
  host: CoreHost,
  sides: SideIndex[],
  moveOf: (side: SideIndex) => BattleMove,
): SideIndex[] {
  const trick = host.field.trickRoom > 0;
  return [...sides].sort((a, b) => {
    const pa = priorityOf(host, a, moveOf(a));
    const pb = priorityOf(host, b, moveOf(b));
    if (pa !== pb) return pb - pa;
    const sa = effectiveSpeed(host, a);
    const sb = effectiveSpeed(host, b);
    if (sa !== sb) return trick ? sa - sb : sb - sa;
    return host.rng.next() < 0.5 ? -1 : 1;
  });
}
