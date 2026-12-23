/** What the player could have done at a point, and how the battle goes on from there. */
import { SeededRng } from '../../core/utils/rng';
import { canUseStatusMoves, isStatusMove, moveDamageRange, type TeamBattle } from '../engine';
import type { TeamAction } from '../engine';
import { applyBelief } from './belief';
import { moveName, partyName, type DecisionPoint } from './record';
import { COACH, type BattleSetupRecord, type CoachChoice } from './types';

export function choiceKey(c: CoachChoice): string {
  if (c.kind !== 'move') return `${c.kind}${c.to}`;
  return `move${c.index}${c.tera ? 't' : ''}>${c.pivotTo ?? ''}`;
}

/** The move indices the player may pick now; empty means Struggle. */
function openMoves(tb: TeamBattle): number[] {
  if (tb.mustStruggle(0)) return [];
  const me = tb.active(0);
  const forced = tb.forcedMove(0);
  return me.battler.moves.flatMap((move, i) => {
    if (tb.moveLock(0, i) !== null) return [];
    if (forced !== null) return forced === i ? [i] : [];
    const pp = me.pp[i] ?? Infinity;
    return pp > 0 && (!isStatusMove(move) || canUseStatusMoves(me)) ? [i] : [];
  });
}

/** The usable attack that gains most from a Terastallization: the highest sure damage. */
function teraMove(
  tb: TeamBattle,
  open: readonly number[],
  setup: BattleSetupRecord,
): number | null {
  const me = tb.active(0);
  const tera = me.battler.teraType;
  if (!tera || me.terastallized || !tb.canTerastallize(0)) return null;
  let best: number | null = null;
  let most = 0;
  for (const i of open) {
    const move = me.battler.moves[i]!;
    if (isStatusMove(move)) continue;
    const [low = 0] = moveDamageRange({
      attacker: { ...me, terastallized: tera },
      defender: tb.active(1),
      field: tb.state.field,
      move,
      crit: false,
      rules: setup.rules,
      flashFire: me.volatiles.flashFire,
      defenderScreens: tb.state.field.screens[1],
      attackerIndex: 0,
    });
    if (low > most) {
      most = low;
      best = i;
    }
  }
  return best;
}

export function legalChoices(
  tb: TeamBattle,
  forced: boolean,
  setup: BattleSetupRecord,
): CoachChoice[] {
  const bench = tb.benchedSwitches(0);
  if (forced) return bench.map((to) => ({ kind: 'send', to, name: partyName(tb, to) }));

  const open = openMoves(tb);
  const choices: CoachChoice[] = [];
  const add = (index: number, tera: boolean): void => {
    const move = { kind: 'move', index, tera, move: moveName(tb, index) } as const;
    if (tb.active(0).battler.moves[index]?.pivot && bench.length) {
      for (const to of bench) {
        choices.push({ ...move, pivotTo: to, pivotName: partyName(tb, to) });
      }
    } else choices.push(move);
  };
  for (const i of open) add(i, false);
  if (!open.length) choices.push({ kind: 'move', index: 0, tera: false, move: 'struggle' });
  const tera = teraMove(tb, open, setup);
  if (tera !== null) add(tera, true);
  if (tb.canSwitch(0)) {
    for (const to of bench) choices.push({ kind: 'switch', to, name: partyName(tb, to) });
  }
  return choices;
}

export function actionOf(c: Exclude<CoachChoice, { kind: 'send' }>): TeamAction {
  if (c.kind === 'switch') return { type: 'switch', to: c.to };
  return c.pivotTo === undefined
    ? { type: 'move', index: c.index, tera: c.tera }
    : { type: 'move', index: c.index, tera: c.tera, pivotTo: c.pivotTo };
}

/** Foe replacements happen on their own, as on the match screen. */
function settle(tb: TeamBattle): void {
  for (let i = 0; i < 8 && !tb.state.finished && tb.mustSwitch(1); i++) tb.autoForceSwitch(1);
}

export function applyChoice(tb: TeamBattle, choice: CoachChoice): void {
  if (choice.kind === 'send') tb.forceSwitch(0, choice.to);
  // The foe chooses from the position before the turn and never learns the player's choice.
  else tb.takeTurn(actionOf(choice), tb.chooseAction(1));
  settle(tb);
}

/** Plays to the end: 1 win, 0 loss; at the turn cap the healthier team counts three quarters. */
export function playout(
  tb: TeamBattle,
  careless: boolean,
  rng: SeededRng,
  setup: BattleSetupRecord,
): number {
  const start = tb.state.turn;
  for (let i = 0; i < COACH.maxTurnsPlayout * 3; i++) {
    settle(tb);
    if (tb.state.finished || tb.state.turn - start >= COACH.maxTurnsPlayout) break;
    const forced = tb.mustSwitch(0);
    if (careless && rng.chance(COACH.careless)) {
      applyChoice(tb, rng.pick(legalChoices(tb, forced, setup)));
    } else if (forced) {
      tb.autoForceSwitch(0);
    } else {
      const action = tb.chooseAction(0, 'strong');
      tb.takeTurn(action, tb.chooseAction(1));
    }
  }
  if (tb.state.finished) return tb.state.winner === 0 ? 1 : 0;
  const share = (side: 0 | 1): number =>
    tb.state.parties[side].reduce((sum, s) => sum + s.currentHp / s.maxHp, 0);
  return share(0) > share(1) ? 0.75 : 0.25;
}

/** One playout of `choice` at `point`; equal seeds give two choices the same dice and guesses. */
export function rollout(
  point: DecisionPoint,
  choice: CoachChoice,
  seed: string,
  sample: number,
  setup: BattleSetupRecord,
): number {
  const tb = point.state.fork(seed);
  applyBelief(tb, point.knowledge, new SeededRng(`${seed}|belief`));
  applyChoice(tb, choice);
  return playout(tb, sample % 2 === 1, new SeededRng(`${seed}|player`), setup);
}
