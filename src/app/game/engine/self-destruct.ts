/** Explosion & co.: the user faints as the price of its move. */
import type { CoreHost } from './core-host';
import type { BattleEvent, BattleSide, SideIndex } from './battle-types';

export function selfDestruct(
  host: CoreHost,
  side: SideIndex,
  user: BattleSide,
  events: BattleEvent[],
): void {
  const lost = user.currentHp;
  user.currentHp = 0;
  events.push({
    kind: 'damage',
    side,
    amount: lost,
    effectiveness: 1,
    crit: false,
    remainingHp: 0,
    maxHp: user.maxHp,
  });
  host.onIndirect?.(side, events);
}
