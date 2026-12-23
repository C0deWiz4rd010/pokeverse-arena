/** Held items that react during a battle: berries, hit triggers and losing the item. */
import { heal } from './health';
import { itemById } from './items';
import { hasOmen } from './omens';
import { applyMoveBoosts } from './stat-changes';
import type { CoreHost } from './core-host';
import type { BattleEvent, SideIndex } from './battle-types';

/**
 * Reactive held items, checked right after HP or status changes (and as an end-of-turn
 * fallback): Lum Berry cures a status, Sitrus Berry heals at half HP or less.
 */
export function checkReactiveItem(host: CoreHost, side: SideIndex, events: BattleEvent[]): void {
  const s = host.active(side);
  if (s.itemUsed || s.currentHp <= 0) return;
  const item = itemById(s.battler.item);
  if (!item) return;
  if (item.curesStatus && s.status !== 'none') {
    if (item.curesStatus === 'all' || item.curesStatus === s.status) {
      s.status = 'none';
      s.sleepTurns = 0;
      s.toxicCounter = 0;
      s.itemUsed = true;
      events.push({
        kind: 'cure',
        side,
        text: `${s.battler.name}'s ${item.name} cured its status!`,
      });
      return;
    }
  }
  // Under Dry Spell the berry is kept rather than eaten for nothing.
  if (item.pinchHeal && s.currentHp <= s.maxHp / 2 && !hasOmen(host.rules, 'no-healing')) {
    s.itemUsed = true;
    heal(
      host,
      side,
      Math.floor(s.maxHp * item.pinchHeal),
      events,
      `${s.battler.name} restored HP with its Berry!`,
    );
  }
}

/** Reactions to a landed hit: Weakness Policy, Air Balloon. */
export function reactToHit(
  host: CoreHost,
  defenderIndex: SideIndex,
  effectiveness: number,
  events: BattleEvent[],
): void {
  const d = host.active(defenderIndex);
  if (d.currentHp <= 0 || d.itemUsed) return;
  const item = itemById(d.battler.item);
  if (item?.airBalloon) {
    d.itemUsed = true;
    events.push({
      kind: 'item',
      side: defenderIndex,
      item: item.id,
      text: `${d.battler.name}'s Air Balloon popped!`,
    });
  } else if (item?.weaknessPolicy && effectiveness > 1) {
    d.itemUsed = true;
    events.push({
      kind: 'item',
      side: defenderIndex,
      item: item.id,
      text: `${d.battler.name}'s Weakness Policy was triggered!`,
    });
    applyMoveBoosts(host, defenderIndex, { attack: 2, 'special-attack': 2 }, events);
  }
}

export function knockOffItem(
  host: CoreHost,
  defenderIndex: SideIndex,
  events: BattleEvent[],
): void {
  const d = host.active(defenderIndex);
  const item = d.battler.item;
  if (!item || d.itemUsed || d.currentHp <= 0) return;
  // Replace the battler copy so the team's original build keeps its item.
  d.battler = { ...d.battler, item: undefined };
  d.volatiles.lockedMove = null;
  events.push({
    kind: 'item',
    side: defenderIndex,
    item,
    text: `${d.battler.name} lost its ${itemById(item)?.name ?? 'item'}!`,
  });
}
