/** The one fact that makes the better choice understandable, or none. */
import {
  absorbFor,
  barrierHp,
  moveDamageRange,
  moveEffectiveness,
  sideTypes,
  type BattleMove,
  type BattleSide,
  type TeamAction,
  type TeamBattle,
} from '../engine';
import { assumedAttack } from './belief';
import type { DecisionPoint } from './record';
import { actionOf } from './rollout';
import type { BattleSetupRecord, CoachChoice, CoachReason } from './types';

const REPLAYS: CoachReason = { kind: 'replays-only' };

/** Turns played to prove a knockout claim: enough to meet a one-in-ten flinch. */
const KO_TRIALS = 64;

const average = (xs: readonly number[]): number =>
  xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

function rolls(
  tb: TeamBattle,
  attacker: BattleSide,
  defender: BattleSide,
  defendingSide: 0 | 1,
  move: BattleMove,
  setup: BattleSetupRecord,
  crit = false,
): number[] {
  const range = moveDamageRange({
    attacker,
    defender,
    field: tb.state.field,
    move,
    crit,
    rules: setup.rules,
    flashFire: attacker.volatiles.flashFire,
    defenderScreens: tb.state.field.screens[defendingSide],
    attackerIndex: defendingSide === 0 ? 1 : 0,
  });
  // Absorbing abilities and the Air Balloon act outside the damage formula.
  return absorbFor(attacker, defender, move) ? range.map(() => 0) : range;
}

/** The foe's attacks the player has seen, or one plain attack per type when there are none. */
function foeAttacks(foe: BattleSide): { moves: BattleMove[]; assumed: boolean } {
  const seen = (foe.revealed ?? [])
    .flatMap((i) => foe.battler.moves[i] ?? [])
    .filter((m) => m.power > 0 && m.damageClass !== 'status');
  if (seen.length) return { moves: seen, assumed: false };
  return { moves: foe.battler.types.map((t) => assumedAttack(foe, t, 90)), assumed: true };
}

/**
 * The move played again against what the foe really did, on other dice. A heal, a burn,
 * paralysis, an earlier knockout or a charging turn show up here; damage rolls on the position
 * before the turn see none of them.
 */
function tryKnockout(
  point: DecisionPoint,
  better: Extract<CoachChoice, { kind: 'move' }>,
  foeAction: TeamAction,
): { always: boolean; rate: number; unhindered: boolean; foeFirst: ReadonlySet<string> } {
  const foeFirst = new Set<string>();
  let hits = 0;
  let kills = 0;
  let unhindered = true;
  for (let i = 0; i < KO_TRIALS; i++) {
    const events = point.state.fork(`ko|${i}`).takeTurn(actionOf(better), foeAction);
    const mine = events.findIndex((e) => e.kind === 'move' && e.side === 0);
    if (mine < 0) unhindered = false;
    for (const e of mine < 0 ? events : events.slice(0, mine)) {
      if (e.kind !== 'move' || e.side !== 1) continue;
      unhindered = false;
      foeFirst.add(e.move);
    }
    if (events.some((e) => e.kind === 'miss' && e.side === 0)) continue;
    hits++;
    const after = mine < 0 ? [] : events.slice(mine + 1);
    const fell = after.some((e) => e.kind === 'damage' && e.side === 1 && e.remainingHp === 0);
    // A foe that survives the hit and then faints in its confusion was not knocked out by it.
    const itself = after.some((e) => e.kind === 'status' && e.text.includes('in its confusion'));
    if (fell && !itself) kills++;
  }
  const rate = hits > 0 ? kills / hits : 0;
  return { always: hits > 0 && kills === hits, rate, unhindered, foeFirst };
}

/**
 * Whether a move the foe got in first can never stop the knockout. Replays cannot tell: a rare
 * burn or critical hit need not show up in any of them.
 */
function cannotStop(
  tb: TeamBattle,
  foe: BattleSide,
  me: BattleSide,
  name: string,
  setup: BattleSetupRecord,
): boolean {
  const move = foe.battler.moves.find((m) => m.name === name);
  if (!move) return false;
  // What a status move does at random, it does often enough for the replays to meet it.
  if (move.power <= 0 || move.damageClass === 'status') return true;
  // A larger critical hit would also drain more, or cost the foe more in recoil.
  if (move.secondary || move.ohko || move.drain || move.recoil) return false;
  const worst = Math.max(...rolls(tb, foe, me, 0, move, setup, true));
  return worst * (move.multiHit?.[1] ?? 1) < me.currentHp;
}

/** HP the boss barrier still lets through, or null without a barrier. */
function barrierRoom(tb: TeamBattle): number | null {
  const boss = tb.state.boss;
  if (!boss || boss.fired || tb.state.active[1] !== tb.state.parties[1].length - 1) return null;
  const foe = tb.active(1);
  const floor = barrierHp(foe, boss);
  // Carried in below the barrier: it never goes up.
  return foe.currentHp < floor ? null : foe.currentHp - floor;
}

function moveReason(
  tb: TeamBattle,
  point: DecisionPoint,
  better: Extract<CoachChoice, { kind: 'move' }>,
  setup: BattleSetupRecord,
): CoachReason {
  const me = tb.active(0);
  const move = me.battler.moves[better.index];
  if (!move || move.power <= 0 || move.damageClass === 'status') return REPLAYS;
  // The numbers below are about the Pokémon the player faced: not if it left or shielded itself.
  const foeAction = point.foeAction;
  if (!foeAction || foeAction.type === 'switch') return REPLAYS;
  // A Terastallization comes before every move, so the hit lands on the new type.
  const faced = tb.active(1);
  const foe =
    foeAction.type === 'move' && foeAction.tera
      ? { ...faced, terastallized: point.state.active(1).battler.teraType }
      : faced;
  if (foeAction?.type === 'move' && foe.battler.moves[foeAction.index]?.protect) return REPLAYS;
  if (foe.volatiles.substitute > 0) return REPLAYS;

  const room = barrierRoom(tb);
  const capped = (xs: number[]): number[] =>
    room === null ? xs : xs.map((x) => Math.min(x, room));
  const attacker =
    better.tera && me.battler.teraType ? { ...me, terastallized: me.battler.teraType } : me;
  const alt = capped(rolls(tb, attacker, foe, 1, move, setup));
  const was = point.actual.kind === 'move' ? me.battler.moves[point.actual.index] : undefined;
  const actual =
    was && was.power > 0 && was.damageClass !== 'status'
      ? capped(rolls(tb, me, foe, 1, was, setup))
      : null;

  const lethal = alt.filter((x) => x >= foe.currentHp).length;
  const before = actual?.filter((x) => x >= foe.currentHp).length ?? 0;
  if (lethal > before) {
    const trial = tryKnockout(point, better, foeAction);
    const accuracy = move.accuracy || 100;
    // The foe's real moves: the believed ones are partly guessed.
    const real = { ...foe, battler: point.state.active(1).battler };
    const sure = (): boolean =>
      trial.unhindered ||
      (trial.foeFirst.size > 0 &&
        [...trial.foeFirst].every((name) => cannotStop(tb, real, attacker, name, setup)));
    if (lethal === alt.length && trial.always && sure()) return { kind: 'ko-sure', accuracy };
    // "In 9 of 16 cases" counts damage rolls only: nothing else may get in the way, and the
    // replays have to bear the number out.
    const borneOut = trial.rate > 0 && trial.rate >= lethal / alt.length / 2;
    if (lethal < alt.length && accuracy === 100 && trial.unhindered && borneOut) {
      return { kind: 'ko-chance', rolls: lethal };
    }
  }
  if (actual && was) {
    const [a, b] = [average(alt), average(actual)];
    const hit = (m: BattleMove): number => (m.accuracy || 100) / 100;
    if (b > 0 && a >= b * 1.3 && a * hit(move) >= b * hit(was) * 1.3) {
      return { kind: 'more-damage', alt: Math.round(a), actual: Math.round(b) };
    }
  }
  return REPLAYS;
}

function switchReason(
  tb: TeamBattle,
  point: DecisionPoint,
  to: number,
  setup: BattleSetupRecord,
): CoachReason {
  const foe = tb.active(1);
  const incoming = tb.state.parties[0][to];
  const actual = point.actual;
  const stayed = actual.kind === 'move' ? tb.active(0) : tb.state.parties[0][actual.to];
  if (!incoming || !stayed) return REPLAYS;
  const attacks = foeAttacks(foe);
  const worst = (mon: BattleSide): number =>
    Math.max(...attacks.moves.map((m) => average(rolls(tb, foe, mon, 0, m, setup)))) / mon.maxHp;
  const [alt, was] = [worst(incoming), worst(stayed)];
  if (alt <= was * 0.7 && was > 0) {
    return {
      kind: 'takes-less',
      altPct: Math.round(alt * 100),
      actualPct: Math.round(was * 100),
      assumed: attacks.assumed,
    };
  }
  const weakness = incoming.battler.moves.some(
    (m) =>
      m.power > 0 &&
      m.damageClass !== 'status' &&
      !absorbFor(incoming, foe, m) &&
      moveEffectiveness(m, sideTypes(foe), setup.rules) >= 2,
  );
  return weakness ? { kind: 'hits-weakness' } : REPLAYS;
}

/** `tb` is a fork at the point with the player's knowledge applied. */
export function reasonFor(
  tb: TeamBattle,
  point: DecisionPoint,
  better: CoachChoice,
  setup: BattleSetupRecord,
): CoachReason {
  // Before the first turn Intimidate and the like have yet to fire, and every number needs them.
  tb.start();
  return better.kind === 'move'
    ? moveReason(tb, point, better, setup)
    : switchReason(tb, point, better.to, setup);
}
