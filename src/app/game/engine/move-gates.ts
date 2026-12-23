/** What can stop a Pokémon before its move comes out: flinch, recharge, status, confusion, Taunt. */
import { barrierLine, other } from './core-shared';
import { DAMAGE_ROLLS, computeDamage } from './damage';
import { checkReactiveItem } from './held-items';
import { canUseStatusMoves, isStatusMove } from './move-checks';
import { stageMultiplier } from './stat-stages';
import { resolveMoveGate } from './status';
import type { CoreHost } from './core-host';
import type { BattleEvent, BattleMove, SideIndex } from './battle-types';

/** Confusion gate: returns true when the Pokémon hurt itself instead of moving. */
function confusionBlocks(host: CoreHost, side: SideIndex, events: BattleEvent[]): boolean {
  const s = host.active(side);
  const v = s.volatiles;
  v.confusionTurns -= 1;
  if (v.confusionTurns <= 0) {
    v.confusionTurns = 0;
    events.push({ kind: 'status', text: `${s.battler.name} snapped out of its confusion!` });
    return false;
  }
  events.push({ kind: 'status', text: `${s.battler.name} is confused!` });
  if (host.rng.next() >= 1 / 3) return false;
  // Self-hit: a typeless 40-power physical attack against its own Defense.
  const atk = Math.max(
    1,
    Math.floor(s.battler.stats.attack * stageMultiplier('attack', s.stages.attack)),
  );
  const def = Math.max(
    1,
    Math.floor(s.battler.stats.defense * stageMultiplier('defense', s.stages.defense)),
  );
  const roll = host.rng.pick(DAMAGE_ROLLS);
  const hit = computeDamage({
    level: s.battler.level,
    power: 40,
    attack: atk,
    defense: def,
    stab: 1,
    typeEffectiveness: 1,
    crit: false,
    roll,
  });
  const taken = host.capDamage?.(side, hit.damage) ?? hit.damage;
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
  events.push({ kind: 'status', text: `${s.battler.name} hurt itself in its confusion!` });
  if (taken < hit.damage) events.push(barrierLine(s.battler.name));
  host.onIndirect?.(side, events);
  checkReactiveItem(host, side, events);
  host.onMoveDone?.(side, other(side), events);
  return true;
}

/** Run every pre-move gate in order; false means the move does not come out this turn. */
export function passesMoveGates(
  host: CoreHost,
  side: SideIndex,
  move: BattleMove,
  events: BattleEvent[],
): boolean {
  const attackerSide = host.active(side);
  const name = attackerSide.battler.name;
  const av = attackerSide.volatiles;

  // Being stopped on the strike turn cancels a charged move (Gen 9).
  if (av.flinch) {
    av.charging = null;
    events.push({ kind: 'flinch', side, text: `${name} flinched!` });
    return false;
  }
  if (av.recharging) {
    av.recharging = false;
    events.push({ kind: 'status', text: `${name} must recharge!` });
    return false;
  }
  const gate = resolveMoveGate(name, attackerSide.status, attackerSide.sleepTurns, host.rng.next());
  attackerSide.status = gate.status;
  attackerSide.sleepTurns = gate.sleepTurns;
  if (gate.message && (gate.status === 'none' || !gate.canMove)) {
    if (gate.status === 'none') events.push({ kind: 'cure', side, text: gate.message });
    else events.push({ kind: 'status', text: gate.message });
  }
  if (!gate.canMove) {
    av.charging = null;
    return false;
  }

  if (av.confusionTurns > 0 && confusionBlocks(host, side, events)) {
    av.charging = null;
    return false;
  }

  const isStatus = isStatusMove(move);
  if (av.taunt > 0 && isStatus) {
    events.push({ kind: 'status', text: `${name} can't use ${move.name} after the taunt!` });
    return false;
  }
  if (isStatus && !canUseStatusMoves(attackerSide)) {
    events.push({
      kind: 'status',
      text: `${name} can't use status moves while holding an Assault Vest!`,
    });
    return false;
  }
  return true;
}
