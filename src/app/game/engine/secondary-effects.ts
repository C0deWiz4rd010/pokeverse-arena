/** Everything a connected damaging move does after its hits: drain, recoil, secondaries, pivot. */
import { abilityById } from './abilities';
import { sheerForceApplies } from './damage';
import { heal } from './health';
import { knockOffItem } from './held-items';
import { indirectDamage } from './indirect-damage';
import { itemById } from './items';
import type { HitTotals } from './move-hits';
import { selfDestruct } from './self-destruct';
import { applyMoveBoosts, changeStage } from './stat-changes';
import { confuse, inflictStatus } from './status-changes';
import type { CoreHost } from './core-host';
import type { BattleEvent, BattleMove, SideIndex } from './battle-types';

function applySecondary(
  host: CoreHost,
  side: SideIndex,
  defenderIndex: SideIndex,
  move: BattleMove,
  events: BattleEvent[],
): void {
  const sec = move.secondary!;
  if (sec.status) inflictStatus(host, defenderIndex, sec.status, events);
  if (sec.confusion) confuse(host, defenderIndex, events);
  if (sec.boosts) {
    const target = sec.boostTarget === 'self' ? side : defenderIndex;
    applyMoveBoosts(host, target, sec.boosts, events, target !== side);
  }
  if (sec.flinch) {
    // Cleared at the start of every turn, so it only bites if the target moves later this turn.
    host.active(defenderIndex).volatiles.flinch = true;
  }
}

export function applyAftermath(
  host: CoreHost,
  side: SideIndex,
  defenderIndex: SideIndex,
  move: BattleMove,
  { totalDamage, hpDamage }: HitTotals,
  events: BattleEvent[],
): void {
  const attackerSide = host.active(side);
  const defenderSide = host.active(defenderIndex);
  const name = attackerSide.battler.name;

  if (
    defenderSide.currentHp <= 0 &&
    attackerSide.currentHp > 0 &&
    abilityById(attackerSide.battler.ability)?.moxie
  ) {
    changeStage(host, side, 'attack', 1, events);
  }

  // --- Drain / recoil / Life Orb -----------------------------------------
  if (move.drain && totalDamage > 0) {
    heal(
      host,
      side,
      Math.max(1, Math.floor(totalDamage * move.drain)),
      events,
      `${name} drained energy!`,
    );
  }
  if (move.recoil && totalDamage > 0) {
    indirectDamage(
      host,
      side,
      Math.max(1, Math.floor(totalDamage * move.recoil)),
      events,
      `${name} is hit with recoil!`,
    );
  }
  if (move.recoilMaxHp && attackerSide.currentHp > 0) {
    // Struggle: a quarter of the user's max HP, whatever the damage dealt.
    indirectDamage(
      host,
      side,
      Math.max(1, Math.floor(attackerSide.maxHp * move.recoilMaxHp)),
      events,
      `${name} is hit with recoil!`,
      // Struggle's recoil gets past Magic Guard.
      true,
    );
  }
  const atkItem = itemById(attackerSide.battler.item);
  const atkAbility = abilityById(attackerSide.battler.ability);
  // Sheer Force only removes real secondary effects (and with them the Life Orb recoil).
  const sheerForced = atkAbility?.sheerForce === true && sheerForceApplies(move);
  if (
    atkItem?.recoil &&
    totalDamage > 0 &&
    !atkAbility?.magicGuard &&
    !sheerForced &&
    attackerSide.currentHp > 0
  ) {
    indirectDamage(
      host,
      side,
      Math.max(1, Math.floor(attackerSide.maxHp * atkItem.recoil)),
      events,
      `${name} is hurt by its Life Orb!`,
    );
  }

  // --- Knock Off ----------------------------------------------------------
  if (move.knockOff && hpDamage > 0) knockOffItem(host, defenderIndex, events);

  // --- Secondary effect (Sheer Force trades it for power) -----------------
  if (
    move.secondary &&
    !sheerForced &&
    hpDamage > 0 &&
    defenderSide.currentHp > 0 &&
    host.rng.next() * 100 < move.secondary.chance
  ) {
    applySecondary(host, side, defenderIndex, move, events);
  }

  // --- A Fire hit thaws (after the secondary, so it cannot burn in the same hit) ----
  if (
    move.type === 'fire' &&
    !move.typeless &&
    hpDamage > 0 &&
    defenderSide.currentHp > 0 &&
    defenderSide.status === 'freeze'
  ) {
    defenderSide.status = 'none';
    events.push({
      kind: 'cure',
      side: defenderIndex,
      text: `${defenderSide.battler.name} thawed out!`,
    });
  }

  // --- The user's own stat changes: also on a KO or into a Substitute -----
  const selfFx = move.selfEffect;
  if (
    selfFx &&
    !sheerForced &&
    attackerSide.currentHp > 0 &&
    (selfFx.chance >= 100 || host.rng.next() * 100 < selfFx.chance)
  ) {
    applyMoveBoosts(host, side, selfFx.boosts, events);
  }

  // --- Recharge / self-KO / pivot ----------------------------------------
  if (move.recharge && attackerSide.currentHp > 0) attackerSide.volatiles.recharging = true;
  if (move.selfKo && attackerSide.currentHp > 0) selfDestruct(host, side, attackerSide, events);
  host.onMoveDone?.(side, defenderIndex, events);
  // Last: the party format switches the user out right here, mid-turn.
  if (move.pivot && attackerSide.currentHp > 0 && !host.finished()) {
    host.onPivot?.(side, events);
  }
}
