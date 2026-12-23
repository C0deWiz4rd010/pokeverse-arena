/** How the defender answers a move: absorbing abilities, Air Balloon and contact punishment. */
import { heal } from './health';
import { indirectDamage } from './indirect-damage';
import { itemById } from './items';
import { absorbFor, defenderAbilityFor } from './move-checks';
import { inflictStatus } from './status-changes';
import type { CoreHost } from './core-host';
import type { BattleEvent, BattleMove, SideIndex } from './battle-types';

export function tryAbsorb(
  host: CoreHost,
  side: SideIndex,
  defenderIndex: SideIndex,
  move: BattleMove,
  events: BattleEvent[],
): boolean {
  const defenderSide = host.active(defenderIndex);
  const absorb = absorbFor(host.active(side), defenderSide, move);
  if (!absorb) return false;
  // Air Balloon: floating holders dodge Ground moves until the balloon pops.
  if (absorb.kind === 'balloon') {
    events.push({
      kind: 'item',
      side: defenderIndex,
      item: 'air-balloon',
      text: `${defenderSide.battler.name} floats away from it with its Air Balloon!`,
    });
    return true;
  }
  const ability = absorb.ability;
  const effect = ability.absorb?.effect ?? 'nullify';
  if (effect === 'flash-fire') {
    defenderSide.volatiles.flashFire = true;
    events.push({
      kind: 'ability',
      side: defenderIndex,
      ability: ability.id,
      text: `${defenderSide.battler.name}'s Flash Fire raised its power!`,
    });
  } else if (effect === 'heal25') {
    heal(
      host,
      defenderIndex,
      Math.floor(defenderSide.maxHp / 4),
      events,
      `${defenderSide.battler.name}'s ${ability.name} restored HP!`,
    );
  } else {
    events.push({
      kind: 'ability',
      side: defenderIndex,
      ability: ability.id,
      text: `${defenderSide.battler.name} avoids it with ${ability.name}!`,
    });
  }
  return true;
}

export function applyContactEffects(
  host: CoreHost,
  side: SideIndex,
  defenderIndex: SideIndex,
  move: BattleMove,
  events: BattleEvent[],
): void {
  if (!move.flags?.contact) return;
  const attackerSide = host.active(side);
  const defenderSide = host.active(defenderIndex);
  if (attackerSide.currentHp <= 0) return;
  const defAbility = defenderAbilityFor(attackerSide, defenderSide);
  const defItem = itemById(defenderSide.battler.item);

  if (defAbility?.contactStatus && host.rng.next() * 100 < defAbility.contactStatus.chance) {
    inflictStatus(host, side, defAbility.contactStatus.status, events);
  }
  if (defAbility?.roughSkin) {
    indirectDamage(
      host,
      side,
      Math.max(1, Math.floor(attackerSide.maxHp * defAbility.roughSkin)),
      events,
      `${attackerSide.battler.name} was hurt by Rough Skin!`,
    );
  }
  if (defItem?.rockyHelmet && attackerSide.currentHp > 0) {
    indirectDamage(
      host,
      side,
      Math.max(1, Math.floor(attackerSide.maxHp * defItem.rockyHelmet)),
      events,
      `${attackerSide.battler.name} was hurt by the Rocky Helmet!`,
    );
  }
}
