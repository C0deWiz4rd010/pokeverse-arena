/** Giving PP back with an Ether. Pure; the caller knows each move's full PP. */
import type { PartyMon } from './rpg-types';

/**
 * Restore up to `amount` PP to move `index` (by default the one missing the most). `maxPp` lists the
 * full PP per entry of `mon.moves`. Null when nothing would change.
 */
export function restorePp(mon: PartyMon, maxPp: readonly number[], amount: number, index?: number): PartyMon | null {
  const pp = mon.pp;
  // absent = every move is full
  if (!pp) return null;
  const missing = (i: number): number => Math.max(0, (maxPp[i] ?? 0) - (pp[i] ?? maxPp[i] ?? 0));
  const at = index ?? pp.reduce((best, _, i) => (missing(i) > missing(best) ? i : best), 0);
  if (at < 0 || at >= pp.length || !missing(at)) return null;
  const next = [...pp];
  next[at] = Math.min(maxPp[at]!, pp[at]! + amount);
  return { ...mon, pp: next };
}
