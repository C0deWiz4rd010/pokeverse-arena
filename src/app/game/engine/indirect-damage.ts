/** Damage that no hit dealt: recoil, contact punishment, residuals. */
import { abilityById } from './abilities';
import { checkReactiveItem } from './held-items';
import type { CoreHost } from './core-host';
import type { BattleEvent, SideIndex } from './battle-types';

export function indirectDamage(
  host: CoreHost,
  side: SideIndex,
  amount: number,
  events: BattleEvent[],
  text: string,
  pastMagicGuard = false,
): void {
  const s = host.active(side);
  if (amount <= 0 || s.currentHp <= 0) return;
  // Magic Guard blocks every kind of indirect damage (recoil, Rough Skin, Rocky Helmet, chip, hazards …)
  if (!pastMagicGuard && abilityById(s.battler.ability)?.magicGuard) return;
  s.currentHp = Math.max(0, s.currentHp - amount);
  if (s.currentHp <= 0) host.noteFaint(side);
  events.push({
    kind: 'damage',
    side,
    amount,
    effectiveness: 1,
    crit: false,
    remainingHp: s.currentHp,
    maxHp: s.maxHp,
  });
  if (text) events.push({ kind: 'status', text });
  host.onIndirect?.(side, events);
  checkReactiveItem(host, side, events);
}
