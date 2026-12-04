/**
 * Pure "does this move work?" predicates shared by the turn engine ({@link BattleCore}) and the
 * AI, so both agree on absorb abilities, Air Balloon, accuracy stages, status immunities and the
 * special failure rules of status moves (Thunder Wave vs Ground, powder vs Grass, Prankster vs
 * Dark).
 */
import { abilityById, type Ability } from './abilities';
import type { BattleMove, BattleSide, Field } from './battle-types';
import { battlerGrounded, moveEffectiveness, sideTypes } from './damage';
import { itemById } from './items';
import type { BattleRules } from './rules';
import { stageMultiplier } from './stat-stages';
import { canApplyStatus, type StatusCondition } from './status';
import { terrainBlocksStatus } from './terrain';

/** What stops a move before it lands: an Air Balloon (Ground moves) or an absorbing ability. */
export type Absorb =
  | { readonly kind: 'balloon' }
  | { readonly kind: 'ability'; readonly ability: Ability };

/** True for status / non-damaging moves. */
export function isStatusMove(move: BattleMove): boolean {
  return move.power <= 0 || move.damageClass === 'status';
}

/** The defender's ability as seen by an attacker (Mold Breaker ignores it). */
export function defenderAbilityFor(
  attacker: BattleSide,
  defender: BattleSide,
): Ability | undefined {
  return abilityById(attacker.battler.ability)?.moldBreaker
    ? undefined
    : abilityById(defender.battler.ability);
}

/**
 * Whether the defender absorbs or dodges the move. An Air Balloon only floats over damaging
 * Ground moves; Levitate likewise ignores Ground *status* moves, while the elemental absorbers
 * (Volt Absorb, Water Absorb, Flash Fire) also soak up status moves of their type.
 */
export function absorbFor(
  attacker: BattleSide,
  defender: BattleSide,
  move: BattleMove,
): Absorb | null {
  if (move.typeless) return null;
  const status = isStatusMove(move);
  if (
    !status &&
    move.type === 'ground' &&
    itemById(defender.battler.item)?.airBalloon &&
    !defender.itemUsed
  ) {
    return { kind: 'balloon' };
  }
  const ability = defenderAbilityFor(attacker, defender);
  if (!ability?.absorb || ability.absorb.type !== move.type) return null;
  if (status && ability.absorb.effect === 'nullify') return null;
  return { kind: 'ability', ability };
}

/** Hit chance in percent (100 for never-miss moves) after accuracy and evasion stages. */
export function hitChance(move: BattleMove, attacker: BattleSide, defender: BattleSide): number {
  if (move.accuracy <= 0) return 100;
  if (move.ohko) {
    return Math.max(0, move.accuracy + attacker.battler.level - defender.battler.level);
  }
  return Math.min(
    100,
    (move.accuracy * stageMultiplier('accuracy', attacker.stages.accuracy)) /
      stageMultiplier('evasion', defender.stages.evasion),
  );
}

/** Why a one-hit KO move fails outright (higher-level target or Sturdy), or null. */
export function ohkoBlocked(attacker: BattleSide, defender: BattleSide): string | null {
  if (defender.battler.level > attacker.battler.level) return 'level';
  if (defenderAbilityFor(attacker, defender)?.sturdy) return 'sturdy';
  return null;
}

/**
 * True when the status can be put on the side right now: no other status, no type or ability
 * immunity, no protecting terrain. `attacker` lets Mold Breaker ignore immunity abilities.
 */
export function canInflict(
  target: BattleSide,
  status: StatusCondition,
  field: Field,
  attacker?: BattleSide,
): boolean {
  const ability = attacker
    ? defenderAbilityFor(attacker, target)
    : abilityById(target.battler.ability);
  // Bad poison is poison for every immunity check (Immunity blocks Toxic too).
  const kind = status === 'toxic' ? 'poison' : status;
  if (
    ability?.statusImmunity === 'all' ||
    ability?.statusImmunity === status ||
    ability?.statusImmunity === kind
  )
    return false;
  if (!canApplyStatus(status, sideTypes(target), target.status)) return false;
  return !terrainBlocksStatus(field.terrain, status, battlerGrounded(target));
}

/**
 * Special immunities of status moves aimed at the foe: Thunder Wave cannot paralyse a Pokémon
 * its Electric type cannot touch, powder and spore moves do not work on Grass types, and a
 * Prankster-boosted move fails against a Dark type (Gen 7+).
 */
export function statusMoveImmune(
  move: BattleMove,
  defender: BattleSide,
  rules: BattleRules | undefined,
  pranksterBoosted: boolean,
): boolean {
  const types = sideTypes(defender);
  if (pranksterBoosted && types.includes('dark')) return true;
  if (move.flags?.powder && types.includes('grass')) return true;
  return (
    move.inflictStatus === 'paralysis' &&
    move.type === 'electric' &&
    moveEffectiveness(move, types, rules) === 0
  );
}

/** Whether the holder may use status moves at all (Taunt, Assault Vest). */
export function canUseStatusMoves(side: BattleSide): boolean {
  return side.volatiles.taunt <= 0 && itemById(side.battler.item)?.blocksStatusMoves !== true;
}
