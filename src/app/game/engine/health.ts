/** Restoring HP. */
import { hasOmen } from './omens';
import type { CoreHost } from './core-host';
import type { BattleEvent, SideIndex } from './battle-types';

export function heal(
  host: CoreHost,
  side: SideIndex,
  amount: number,
  events: BattleEvent[],
  text: string,
): void {
  const s = host.active(side);
  if (hasOmen(host.rules, 'no-healing')) return;
  // A fainted Pokémon is not healed back up (a drain after a Rocky Helmet KO).
  if (amount <= 0 || s.currentHp <= 0 || s.currentHp >= s.maxHp) return;
  s.currentHp = Math.min(s.maxHp, s.currentHp + amount);
  events.push({ kind: 'heal', side, amount, remainingHp: s.currentHp, maxHp: s.maxHp, text });
}
