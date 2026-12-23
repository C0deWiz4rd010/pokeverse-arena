/** Putting a status condition or confusion on a side. */
import { doesNotAffect } from './core-shared';
import { checkReactiveItem } from './held-items';
import { canInflict } from './move-checks';
import { rollSleepTurns, statusSetMessage, type StatusCondition } from './status';
import type { CoreHost } from './core-host';
import type { BattleEvent, BattleSide, SideIndex } from './battle-types';

/**
 * Put a non-volatile status on a side. Type and ability immunities and protecting terrain
 * always apply (held orbs included). With `announce` (a status *move*), an immunity is logged
 * as "It doesn't affect …"; `attacker` lets Mold Breaker ignore immunity abilities. A Lum
 * Berry cures the new status at once.
 */
export function inflictStatus(
  host: CoreHost,
  side: SideIndex,
  status: StatusCondition,
  events: BattleEvent[],
  announce = false,
  attacker?: BattleSide,
): boolean {
  const s = host.active(side);
  if (s.status !== 'none' || status === 'none') return false;
  if (!canInflict(s, status, host.field, attacker)) {
    if (announce) events.push({ kind: 'status', text: doesNotAffect(s.battler.name) });
    return false;
  }
  s.status = status;
  s.toxicCounter = 0;
  if (status === 'sleep') s.sleepTurns = rollSleepTurns((a, b) => host.rng.int(a, b));
  events.push({
    kind: 'status-set',
    side,
    status,
    text: statusSetMessage(s.battler.name, status),
  });
  checkReactiveItem(host, side, events);
  return true;
}

/** Confuse a side for 2–5 turns (fails when it already is or hides behind a Substitute). */
export function confuse(host: CoreHost, side: SideIndex, events: BattleEvent[]): boolean {
  const s = host.active(side);
  if (s.volatiles.confusionTurns > 0 || s.volatiles.substitute > 0) return false;
  s.volatiles.confusionTurns = host.rng.int(2, 5);
  events.push({ kind: 'status', text: `${s.battler.name} became confused!` });
  return true;
}
