/** The hit loop of a damaging move: multi-hit, crits and rolls, Substitute, Sturdy and Sash. */
import {
  CRIT_CHANCE,
  DAMAGE_ROLLS,
  computeMoveDamage,
  moveEffectiveness,
  sideTypes,
} from './damage';
import { barrierLine } from './core-shared';
import { checkReactiveItem, reactToHit } from './held-items';
import { itemById } from './items';
import { defenderAbilityFor } from './move-checks';
import { applyContactEffects } from './move-defense';
import { hitSubstitute } from './volatile-moves';
import type { CoreHost } from './core-host';
import type { BattleEvent, BattleMove, BattleSide, SideIndex } from './battle-types';

/** Critical-hit probability for an extra crit-stage count. */
export function critChanceForStage(stage: number): number {
  const table = [CRIT_CHANCE, 1 / 8, 1 / 2, 1];
  return table[Math.max(0, Math.min(3, stage))]!;
}

/** Strikes of a multi-hit move; 2–5 hits land 2/3/4/5 times with 35/35/15/15 %. */
function rollHits(host: CoreHost, [min, max]: readonly [number, number]): number {
  if (min !== 2 || max !== 5) return host.rng.int(min, max);
  const roll = host.rng.next();
  if (roll < 0.35) return 2;
  if (roll < 0.7) return 3;
  return roll < 0.85 ? 4 : 5;
}

/** Fixed-damage moves (Seismic Toss, Night Shade, Super Fang) or null for normal damage. */
function flatDamage(
  host: CoreHost,
  attacker: BattleSide,
  defender: BattleSide,
  move: BattleMove,
): { damage: number; effectiveness: number } | null {
  if (move.fixedDamage === undefined && move.fractionDamage === undefined && !move.ohko) {
    return null;
  }
  const effectiveness = moveEffectiveness(move, sideTypes(defender), host.rules);
  if (effectiveness === 0) return { damage: 0, effectiveness };
  if (move.ohko) return { damage: defender.currentHp, effectiveness };
  const damage =
    move.fixedDamage !== undefined
      ? move.fixedDamage === 'level'
        ? attacker.battler.level
        : move.fixedDamage
      : Math.max(1, Math.floor(defender.currentHp * (move.fractionDamage ?? 0)));
  return { damage, effectiveness };
}

export interface HitTotals {
  /** Includes what a Substitute soaked (drain, recoil, Life Orb). */
  readonly totalDamage: number;
  /** What reached the Pokémon itself (secondary effects, Knock Off). */
  readonly hpDamage: number;
  readonly connected: boolean;
}

export function resolveHits(
  host: CoreHost,
  side: SideIndex,
  defenderIndex: SideIndex,
  move: BattleMove,
  events: BattleEvent[],
): HitTotals {
  const attackerSide = host.active(side);
  const defenderSide = host.active(defenderIndex);
  const hits = move.multiHit ? rollHits(host, move.multiHit) : 1;
  let totalDamage = 0;
  let hpDamage = 0;
  let connected = false;
  for (let h = 0; h < hits; h++) {
    if (defenderSide.currentHp <= 0) break;
    const flat = flatDamage(host, attackerSide, defenderSide, move);
    let crit = false;
    let dealt: number;
    let effectiveness: number;
    if (flat) {
      // Seismic Toss & co: no crit, no roll — only type immunity applies.
      dealt = flat.damage;
      effectiveness = flat.effectiveness;
    } else {
      crit = host.rng.chance(critChanceForStage(move.critStage ?? 0));
      const roll = host.rng.pick(DAMAGE_ROLLS);
      const result = computeMoveDamage({
        attacker: attackerSide,
        defender: defenderSide,
        field: host.field,
        move,
        crit,
        roll,
        rules: host.rules,
        flashFire: attackerSide.volatiles.flashFire,
        defenderScreens: host.field.screens[defenderIndex],
        attackerIndex: side,
      });
      dealt = result.damage;
      effectiveness = result.effectiveness;
      crit = result.crit;
    }

    // A Substitute soaks the hit (sound moves slip past).
    if (defenderSide.volatiles.substitute > 0 && !move.flags?.sound) {
      totalDamage += hitSubstitute(host, defenderIndex, dealt, events);
      connected = true;
      if (defenderSide.volatiles.substitute <= 0) break; // a multi-hit move stops once it breaks
      continue;
    }

    // Sturdy / Focus Sash: survive a full-HP OHKO at 1 HP.
    if (dealt >= defenderSide.currentHp && defenderSide.currentHp === defenderSide.maxHp) {
      const defAbility = defenderAbilityFor(attackerSide, defenderSide);
      const defItem = itemById(defenderSide.battler.item);
      if (defAbility?.sturdy) {
        dealt = defenderSide.maxHp - 1;
        events.push({
          kind: 'ability',
          side: defenderIndex,
          ability: defAbility.id,
          text: `${defenderSide.battler.name} endured the hit with Sturdy!`,
        });
      } else if (defItem?.focusSash && !defenderSide.itemUsed) {
        dealt = defenderSide.maxHp - 1;
        defenderSide.itemUsed = true;
        events.push({
          kind: 'item',
          side: defenderIndex,
          item: defItem.id,
          text: `${defenderSide.battler.name} hung on with its Focus Sash!`,
        });
      }
    }

    const allowed = host.capDamage?.(defenderIndex, dealt) ?? dealt;
    const blocked = allowed < dealt;
    dealt = allowed;
    defenderSide.currentHp = Math.max(0, defenderSide.currentHp - dealt);
    totalDamage += dealt;
    hpDamage += dealt;
    connected = true;
    if (defenderSide.currentHp <= 0) host.noteFaint(defenderIndex);
    events.push({
      kind: 'damage',
      side: defenderIndex,
      amount: dealt,
      effectiveness,
      crit,
      remainingHp: defenderSide.currentHp,
      maxHp: defenderSide.maxHp,
    });
    if (blocked) events.push(barrierLine(defenderSide.battler.name));

    reactToHit(host, defenderIndex, effectiveness, events);
    applyContactEffects(host, side, defenderIndex, move, events);
    checkReactiveItem(host, defenderIndex, events); // Sitrus between hits
    if (defenderSide.currentHp <= 0 || attackerSide.currentHp <= 0) break;
  }
  return { totalDamage, hpDamage, connected };
}
