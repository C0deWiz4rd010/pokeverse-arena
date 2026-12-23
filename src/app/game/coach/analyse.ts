/**
 * The coach's search for the turning point of a lost battle. A generator so the screen can run
 * it in small slices; it yields its progress (0–1) after every single playout.
 */
import { SeededRng } from '../../core/utils/rng';
import type { BattleEvent } from '../engine';
import { applyBelief } from './belief';
import { reasonFor } from './explain';
import { createBattle, replay, type DecisionPoint } from './record';
import { choiceKey, legalChoices, playout, rollout } from './rollout';
import {
  COACH,
  type BattleRecord,
  type CoachChoice,
  type CoachResult,
  type LuckKind,
} from './types';

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const wins = (xs: readonly number[]): number => xs.filter((x) => x > 0.5).length;

interface Candidate {
  readonly k: number;
  readonly choice: CoachChoice;
  readonly gain: number;
}

/** Bad dice against the player in the events of one decision. */
export function badLuck(events: readonly BattleEvent[]): LuckKind | null {
  for (const ev of events) {
    if (ev.kind === 'damage' && ev.side === 0 && ev.crit) return 'crit';
    if (ev.kind === 'miss' && ev.side === 0) return 'miss';
    if (ev.kind === 'flinch' && ev.side === 0) return 'flinch';
  }
  return null;
}

export function* analyse(record: BattleRecord): Generator<number, CoachResult, undefined> {
  if (record.steps.length > COACH.maxSteps) return { kind: 'unavailable' };
  const replayed = replay(record);
  if (!replayed) return { kind: 'unavailable' };
  const points = replayed.points.slice(-COACH.maxDecisions);
  if (!points.length) return { kind: 'none' };

  const alternatives = points.map((p) => {
    const taken = choiceKey(p.actual);
    return legalChoices(p.state, p.forced, record).filter((c) => choiceKey(c) !== taken);
  });
  let done = 0;
  const total =
    alternatives.reduce((n, a) => n + (a.length + 1) * COACH.screen, 0) +
    COACH.top * 2 * COACH.confirm;
  const progress = (): number => Math.min(0.99, ++done / total);

  /** `n` playouts of one choice; `tag` picks the dice, the same for every choice at a point. */
  function* sample(
    point: DecisionPoint,
    choice: CoachChoice,
    tag: string,
    n: number,
  ): Generator<number, number[], undefined> {
    const values: number[] = [];
    for (let i = 0; i < n; i++) {
      values.push(rollout(point, choice, `${record.seed}|coach|${tag}|${i}`, i, record));
      yield progress();
    }
    return values;
  }

  // Screen: cheap playouts for every other choice.
  const chance: number[] = [];
  const candidates: Candidate[] = [];
  for (const [k, point] of points.entries()) {
    const tag = `s|${k}`;
    chance[k] = mean(yield* sample(point, point.actual, tag, COACH.screen));
    let best: Candidate | null = null;
    for (const choice of alternatives[k]!) {
      const gain = mean(yield* sample(point, choice, tag, COACH.screen)) - chance[k];
      if (gain > 0 && (!best || gain > best.gain)) best = { k, choice, gain };
    }
    if (best) candidates.push(best);
  }

  // Confirm on dice the screen never saw, so a lucky screen result does not survive.
  candidates.sort((a, b) => b.gain - a.gain || a.k - b.k);
  let found: { c: Candidate; margin: number; actual: number[]; better: number[] } | null = null;
  for (const c of candidates.slice(0, COACH.top).sort((a, b) => a.k - b.k)) {
    const point = points[c.k]!;
    const actual = yield* sample(point, point.actual, `c|${c.k}`, COACH.confirm);
    const better = yield* sample(point, c.choice, `c|${c.k}`, COACH.confirm);
    const diff = better.map((x, i) => x - actual[i]!);
    const gain = mean(diff);
    const variance = diff.reduce((s, x) => s + (x - gain) ** 2, 0) / (diff.length - 1);
    const margin = gain - COACH.z * Math.sqrt(variance / diff.length);
    if (gain >= COACH.minGain && margin > 0 && (!found || margin > found.margin)) {
      found = { c, margin, actual, better };
    }
  }

  if (found) {
    const point = points[found.c.k]!;
    const seen = point.state.fork(`${record.seed}|coach|explain`);
    applyBelief(seen, point.knowledge, new SeededRng(`${record.seed}|coach|explain`));
    return {
      kind: 'advice',
      turn: point.turn,
      replacement: point.forced,
      actual: point.actual,
      better: found.c.choice,
      winsActual: wins(found.actual),
      winsBetter: wins(found.better),
      samples: COACH.confirm,
      me: point.state.active(0).battler.name,
      foe: point.state.active(1).battler.name,
      reason: reasonFor(seen, point, found.c.choice, record),
    };
  }

  // Nothing to name: was the fight uphill from the start?
  const start: number[] = [];
  for (let i = 0; i < COACH.confirm; i++) {
    const seed = `${record.seed}|coach|m|${i}`;
    const tb = createBattle(record, seed);
    applyBelief(tb, points[0]!.knowledge, new SeededRng(`${seed}|belief`));
    start.push(playout(tb, i % 2 === 1, new SeededRng(`${seed}|player`), record));
    yield progress();
  }
  if (mean(start) <= COACH.matchupAt) {
    return { kind: 'matchup', wins: wins(start), samples: start.length };
  }

  // Or did the dice take it? The battle is lost, so the chance after the last decision is 0.
  const drops = points
    .flatMap((point, k) => {
      const event = badLuck(point.events);
      const drop = chance[k]! - (chance[k + 1] ?? 0);
      return event && drop >= COACH.luckDrop / 2 ? [{ k, event, drop }] : [];
    })
    .sort((a, b) => b.drop - a.drop || a.k - b.k)
    .slice(0, COACH.top);
  for (const d of drops) {
    const at = function* (k: number): Generator<number, number, undefined> {
      const point = points[k];
      if (!point) return 0;
      return mean(yield* sample(point, point.actual, `l|${k}`, COACH.confirm));
    };
    const before = yield* at(d.k);
    if (before - (yield* at(d.k + 1)) >= COACH.luckDrop) {
      return { kind: 'luck', turn: points[d.k]!.turn, event: d.event };
    }
  }
  return { kind: 'none' };
}
