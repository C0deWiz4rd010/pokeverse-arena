/** Damage that no hit dealt: recoil, contact punishment, residuals. */
import { abilityById } from './abilities';
import { barrierLine } from './core-shared';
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
  const taken = host.capDamage?.(side, amount) ?? amount;
  if (taken <= 0) {
    events.push(barrierLine(s.battler.name));
    return;
  }
  s.currentHp = Math.max(0, s.currentHp - taken);
  if (s.currentHp <= 0) host.noteFaint(side);
  events.push({
    kind: 'damage',
    side,
    amount: taken,
    effectiveness: 1,
    crit: false,
    remainingHp: s.currentHp,
    maxHp: s.maxHp,
  });
  if (text) events.push({ kind: 'status', text });
  // After the cause line, which is how the log tells indirect damage from a hit.
  if (taken < amount) events.push(barrierLine(s.battler.name));
  host.onIndirect?.(side, events);
  checkReactiveItem(host, side, events);
}
