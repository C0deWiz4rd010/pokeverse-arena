import { describe, expect, it } from 'vitest';
import { POKEMON_TYPES, effectiveness } from '../../core/utils/type-chart';
import {
  EMPTY_MASTERY,
  MAX_CELLS,
  answer,
  buildRound,
  choicesFor,
  parseMastery,
  questionFor,
  summary,
  type Cell,
  type Mastery,
  type Multiplier,
  type Round,
} from './type-quiz';

/** Plays a round; `right` decides per question whether the true value is chosen. */
function play(round: Round, m: Mastery, right: (i: number) => boolean) {
  let state = { round, mastery: m };
  const asked: string[] = [];
  for (let i = 0; i < state.round.questions.length; i++) {
    const q = state.round.questions[i]!;
    asked.push(q.key);
    const wrong = choicesFor(q).find((c) => c !== q.answer)!;
    state = answer(state.round, state.mastery, right(i) ? q.answer : wrong);
  }
  return { ...state, asked };
}

const veteran: Mastery = { ...EMPTY_MASTERY, answered: 30 };

describe('type quiz', () => {
  it('builds the same round from the same seed', () => {
    expect(buildRound(veteran, 's')).toEqual(buildRound(veteran, 's'));
    expect(buildRound(veteran, 's')).not.toEqual(buildRound(veteran, 't'));
  });

  it('asks ten different matchups with the answers of the chart', () => {
    for (let n = 0; n < 50; n++) {
      const { questions } = buildRound(EMPTY_MASTERY, `r${n}`);
      expect(new Set(questions.map((q) => q.key)).size).toBe(10);
      for (const q of questions) {
        expect(q.defender).toHaveLength(1);
        expect(q.answer).toBe(effectiveness(q.attacker, q.defender));
        expect(choicesFor(q)).toContain(q.answer);
      }
    }
  });

  it('adds three two-type questions after thirty answers', () => {
    const { questions } = buildRound(veteran, 'x');
    const pairs = questions.filter((q) => q.defender.length === 2);
    expect(pairs).toHaveLength(3);
    expect(choicesFor(pairs[0]!)).toEqual([0, 0.25, 0.5, 1, 2, 4]);
  });

  it('asks a missed matchup again about three questions later, once, keeping ten', () => {
    const { round, asked } = play(
      buildRound(EMPTY_MASTERY, 'm'),
      EMPTY_MASTERY,
      (i) => i !== 0 && i !== 3,
    );
    expect(round.questions).toHaveLength(10);
    expect(asked[3]).toBe(asked[0]);
    expect(round.repeated).toEqual([asked[0]]);
    expect(asked.filter((k) => k === asked[0])).toHaveLength(2);
  });

  it('keeps ten questions when everything is wrong', () => {
    const { round, mastery } = play(buildRound(EMPTY_MASTERY, 'w'), EMPTY_MASTERY, () => false);
    expect(round.answers).toHaveLength(10);
    expect(summary(round, mastery).score).toBe(0);
    expect(mastery.rounds).toBe(1);
  });

  it('counts score, misses, learned matchups and the best round', () => {
    const first = play(buildRound(EMPTY_MASTERY, 'p'), EMPTY_MASTERY, (i) => i !== 9);
    const sum = summary(first.round, first.mastery);
    expect(sum.score).toBe(9);
    expect(sum.missed.map((q) => q.key)).toEqual([first.asked[9]]);
    expect(first.mastery.best).toBe(9);
    let m = EMPTY_MASTERY;
    let round = buildRound(m, 'l', { only: ['fire>grass'] });
    for (let i = 0; i < 3; i++) {
      ({ mastery: m } = answer(round, m, 2));
      round = buildRound(m, 'l', { only: ['fire>grass'] });
    }
    expect(summary(round, m).learned).toBe(1);
  });

  it('practises at most ten of the missed matchups', () => {
    const keys = POKEMON_TYPES.map((t) => `normal>${t}`);
    expect(buildRound(EMPTY_MASTERY, 'o', { only: keys.slice(0, 2) }).questions).toHaveLength(2);
    expect(buildRound(EMPTY_MASTERY, 'o', { only: keys }).questions).toHaveLength(10);
  });

  it('asks every practised mistake, also when one is missed again', () => {
    const only = ['fire>grass', 'water>fire', 'ghost>normal'];
    for (let n = 0; n < 20; n++) {
      const { asked, round, mastery } = play(
        buildRound(EMPTY_MASTERY, `o${n}`, { only }),
        EMPTY_MASTERY,
        (i) => i > 0,
      );
      expect([...asked].sort()).toEqual([...only].sort());
      expect(summary(round, mastery).missed.map((q) => q.key)).toEqual([asked[0]]);
    }
  });

  it('asks weak matchups more often than safe ones', () => {
    const cells: Record<string, Cell> = {};
    const weak = new Set<string>();
    const safe = new Set<string>();
    POKEMON_TYPES.forEach((a, i) =>
      POKEMON_TYPES.forEach((d, j) => {
        const key = `${a}>${d}`;
        const isWeak = (i + j) % 2 === 0;
        (isWeak ? weak : safe).add(key);
        cells[key] = { box: isWeak ? 0 : 4, right: 1, wrong: 0 };
      }),
    );
    const m: Mastery = { ...EMPTY_MASTERY, cells };
    let weakSeen = 0;
    let safeSeen = 0;
    for (let n = 0; n < 200; n++) {
      for (const q of buildRound(m, `h${n}`).questions) {
        if (weak.has(q.key)) weakSeen++;
        else safeSeen++;
      }
    }
    expect(weakSeen).toBeGreaterThan(safeSeen * 3);
  });

  it('keeps at most six reviews while new matchups are left', () => {
    const cells: Record<string, Cell> = {};
    for (const d of POKEMON_TYPES) {
      for (const a of POKEMON_TYPES.slice(0, 9))
        cells[`${a}>${d}`] = { box: 0, right: 0, wrong: 1 };
    }
    for (let n = 0; n < 30; n++) {
      const { questions } = buildRound({ ...EMPTY_MASTERY, cells }, `c${n}`);
      expect(questions.filter((q) => cells[q.key]).length).toBeLessThanOrEqual(6);
    }
  });

  it('reads only real matchups from stored data and clamps numbers', () => {
    expect(parseMastery(null)).toBeUndefined();
    expect(parseMastery({ cells: 4 })).toBeUndefined();
    const read = parseMastery({
      cells: {
        'fire>grass': { box: 9, right: -2, wrong: 1.7 },
        'fire>grass+steel': { box: 1, right: 1, wrong: 0 },
        'fire>steel+grass': { box: 1 },
        'fire>fire+fire': { box: 1 },
        'cake>grass': { box: 1 },
        __proto__: { box: 1 },
        'water>fire': 'x',
      },
      rounds: Infinity,
      answered: 'many',
      best: 99,
    })!;
    expect(Object.keys(read.cells)).toEqual(['fire>grass', 'fire>grass+steel']);
    expect(read.cells['fire>grass']).toEqual({ box: 4, right: 0, wrong: 1 });
    expect([read.rounds, read.answered, read.best]).toEqual([0, 0, 10]);
  });

  it('never stores more than the cell limit and keeps single types first', () => {
    const cells: Record<string, Cell> = {};
    for (const a of POKEMON_TYPES) {
      for (const [i, d] of POKEMON_TYPES.entries()) {
        for (const e of POKEMON_TYPES.slice(i + 1)) {
          cells[questionFor(`${a}>${[d, e].sort().join('+')}`)!.key] = {
            box: 1,
            right: 1,
            wrong: 0,
          };
        }
        cells[`${a}>${d}`] = { box: 4, right: 4, wrong: 0 };
      }
    }
    const read = parseMastery({ cells })!;
    expect(Object.keys(read.cells)).toHaveLength(MAX_CELLS);
    expect(Object.keys(read.cells).filter((k) => !k.includes('+'))).toHaveLength(324);
  });

  it('ignores an answer after the last question', () => {
    const done = play(buildRound(EMPTY_MASTERY, 'e'), EMPTY_MASTERY, () => true);
    expect(answer(done.round, done.mastery, 2 as Multiplier).mastery).toBe(done.mastery);
  });
});
