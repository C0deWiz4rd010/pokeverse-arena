/** One move from the gates to its aftermath: charging, Protect, accuracy and immunities. */
import { doesNotAffect, isAimedAtFoe, other } from './core-shared';
import { battlerGrounded, moveEffectiveness, sideTypes } from './damage';
import { itemById } from './items';
import { moveFor } from './move-choice';
import { hitChance, isStatusMove, ohkoBlocked, statusMoveImmune } from './move-checks';
import { tryAbsorb } from './move-defense';
import { passesMoveGates } from './move-gates';
import { resolveHits } from './move-hits';
import { applyAftermath } from './secondary-effects';
import { selfDestruct } from './self-destruct';
import { applyStatusMove } from './status-moves';
import { terrainBlocksPriority } from './terrain';
import { pranksterBoosted, priorityOf } from './turn-order';
import { useProtect } from './volatile-moves';
import type { CoreHost } from './core-host';
import type { BattleEvent, BattleMove, BattleSide, SideIndex } from './battle-types';

/** Remember that this move has been seen (what an honest AI may know about a foe). */
function reveal(s: BattleSide, index: number): void {
  if (index < 0 || s.revealed?.includes(index)) return;
  s.revealed = [...(s.revealed ?? []), index];
}

function spendPp(s: BattleSide, index: number): void {
  const move = index >= 0 ? s.battler.moves[index] : undefined;
  if (move?.pp !== undefined && Number.isFinite(s.pp[index])) {
    s.pp[index] = Math.max(0, s.pp[index]! - 1);
  }
}

/**
 * Run one move for `side`. `moveIndex` must already be resolved through `resolveMoveIndex`
 * (it may be -1 for Struggle).
 */
export function executeMove(
  host: CoreHost,
  side: SideIndex,
  moveIndex: number,
  events: BattleEvent[],
): void {
  const user = host.active(side);
  const move = moveFor(host, side, moveIndex);
  const used = runMove(host, side, moveIndex, events);
  // Explosion & co.: the user faints once the move was used — also on a miss or into
  // Protect (a hit that connects already took care of it before the faint checks).
  if (move.selfKo && used && user.currentHp > 0 && !host.finished()) {
    selfDestruct(host, side, user, events);
    host.onMoveDone?.(side, other(side), events);
  }
}

/** True once the move got past its gates and was announced (used for Explosion's self-KO). */
function runMove(
  host: CoreHost,
  side: SideIndex,
  moveIndex: number,
  events: BattleEvent[],
): boolean {
  const attackerSide = host.active(side);
  const move = moveFor(host, side, moveIndex);
  const name = attackerSide.battler.name;
  const av = attackerSide.volatiles;

  if (!passesMoveGates(host, side, move, events)) return false;

  // --- Two-turn moves: charge now, strike next turn ------------------------
  const striking = move.charge !== undefined && av.charging === moveIndex;
  if (move.charge && !striking && move.charge.skipWeather !== host.field.weather) {
    spendPp(attackerSide, moveIndex);
    av.charging = moveIndex;
    av.lastMove = moveIndex;
    reveal(attackerSide, moveIndex);
    events.push({ kind: 'move', side, attacker: name, move: move.name });
    events.push({ kind: 'status', text: `${name} is charging up!` });
    return false;
  }
  if (striking) av.charging = null;
  else spendPp(attackerSide, moveIndex);

  av.lastMove = moveIndex >= 0 ? moveIndex : null;
  if (!move.protect) av.protectCount = 0;
  if (moveIndex >= 0 && itemById(attackerSide.battler.item)?.choiceLock && av.lockedMove === null) {
    av.lockedMove = moveIndex;
  }

  reveal(attackerSide, moveIndex);
  events.push({ kind: 'move', side, attacker: name, move: move.name });
  // Explosion & co.: the user goes down before anything its move knocks out.
  if (move.selfKo) host.noteFaint(side);
  resolveAnnouncedMove(host, side, move, events);
  return true;
}

function resolveAnnouncedMove(
  host: CoreHost,
  side: SideIndex,
  move: BattleMove,
  events: BattleEvent[],
): void {
  const attackerSide = host.active(side);
  const defenderIndex = other(side);
  const defenderSide = host.active(defenderIndex);
  const name = attackerSide.battler.name;

  // --- Protect ------------------------------------------------------------
  if (move.protect) {
    useProtect(host, attackerSide, events);
    return;
  }
  if (defenderSide.volatiles.protect && isAimedAtFoe(move)) {
    events.push({ kind: 'status', text: `${defenderSide.battler.name} protected itself!` });
    return;
  }

  // --- Status / non-damaging moves ---------------------------------------
  if (isStatusMove(move)) {
    if (isAimedAtFoe(move)) {
      // Same accuracy rules as attacks (accuracy and evasion stages apply).
      if (
        move.accuracy > 0 &&
        host.rng.next() * 100 >= hitChance(move, attackerSide, defenderSide)
      ) {
        events.push({ kind: 'miss', side, attacker: name, move: move.name });
        return;
      }
      if (statusMoveImmune(move, defenderSide, host.rules, pranksterBoosted(host, side, move))) {
        events.push({ kind: 'status', text: doesNotAffect(defenderSide.battler.name) });
        return;
      }
      if (tryAbsorb(host, side, defenderIndex, move, events)) return;
    } else if (move.accuracy > 0 && host.rng.next() * 100 >= move.accuracy) {
      events.push({ kind: 'miss', side, attacker: name, move: move.name });
      return;
    }
    applyStatusMove(host, side, defenderIndex, move, events);
    return;
  }

  // --- Psychic Terrain blocks increased-priority moves vs grounded --------
  if (
    terrainBlocksPriority(
      host.field.terrain,
      priorityOf(host, side, move),
      battlerGrounded(defenderSide),
    )
  ) {
    events.push({
      kind: 'status',
      text: `${defenderSide.battler.name} is protected by the terrain!`,
    });
    return;
  }

  // --- One-hit KO moves fail on higher-level targets and Sturdy -----------
  if (move.ohko && ohkoBlocked(attackerSide, defenderSide)) {
    events.push({ kind: 'status', text: doesNotAffect(defenderSide.battler.name) });
    return;
  }

  // --- Accuracy -----------------------------------------------------------
  if (move.accuracy > 0 && host.rng.next() * 100 >= hitChance(move, attackerSide, defenderSide)) {
    events.push({ kind: 'miss', side, attacker: name, move: move.name });
    return;
  }

  // --- Defender ability immunities (absorb) / Air Balloon ----------------
  if (tryAbsorb(host, side, defenderIndex, move, events)) return;

  // --- Type immunity: the move does not connect at all -------------------
  // (no contact effects, no Air Balloon pop, no pivot, no Substitute hit, one log line)
  if (moveEffectiveness(move, sideTypes(defenderSide), host.rules) === 0) {
    events.push({
      kind: 'damage',
      side: defenderIndex,
      amount: 0,
      effectiveness: 0,
      crit: false,
      remainingHp: defenderSide.currentHp,
      maxHp: defenderSide.maxHp,
    });
    return;
  }

  // --- Damage (with multi-hit) -------------------------------------------
  const totals = resolveHits(host, side, defenderIndex, move, events);
  host.onHits?.(defenderIndex, events);
  if (totals.connected) applyAftermath(host, side, defenderIndex, move, totals, events);
}
