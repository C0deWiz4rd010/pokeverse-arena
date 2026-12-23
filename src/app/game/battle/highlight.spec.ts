import { describe, expect, it } from 'vitest';
import { makeBattler, makeMove } from '../../../testing/battle';
import { TeamBattle, type BattleEvent, type Battler, type SideIndex } from '../engine';
import {
  buildHighlightShare,
  HighlightRecorder,
  momentReason,
  WEIGHTS,
  type FighterState,
  type ScoredMoment,
} from './highlight';

const fighter = (id: number, hp = 100, maxHp = 100): FighterState => ({
  fighter: {
    id,
    name: `mon-${id}`,
    level: 50,
    types: ['normal'],
    sprite: '',
    moves: [{ name: 'flamethrower', type: 'fire' }],
  },
  hp,
  maxHp,
});

const turn = (n: number): BattleEvent => ({ kind: 'turn', turn: n });
const move = (side: SideIndex, name = 'flamethrower'): BattleEvent => ({
  kind: 'move',
  side,
  attacker: 'x',
  move: name,
});
const hit = (
  side: SideIndex,
  amount: number,
  remainingHp: number,
  more: { crit?: boolean; effectiveness?: number } = {},
): BattleEvent => ({
  kind: 'damage',
  side,
  amount,
  remainingHp,
  maxHp: 100,
  crit: false,
  effectiveness: 1,
  ...more,
});
const faint = (side: SideIndex): BattleEvent => ({ kind: 'faint', side, name: 'x' });
const note = (text: string): BattleEvent => ({ kind: 'status', text });

function record(
  events: BattleEvent[],
  opts: { mine?: FighterState; foe?: FighterState; standing?: [number, number] } = {},
): ScoredMoment | null {
  const r = new HighlightRecorder(
    [opts.mine ?? fighter(1), opts.foe ?? fighter(2)],
    opts.standing ?? [3, 3],
  );
  r.record(events, () => undefined);
  return r.best(0);
}

describe('HighlightRecorder', () => {
  it('sums a multi-hit move into one moment', () => {
    const m = record([turn(1), move(0), hit(1, 40, 60), hit(1, 40, 20, { crit: true })]);
    expect(m).toMatchObject({ hits: 2, share: 0.8, crit: true, hpBefore: 100, hpAfter: 20 });
    expect(m?.moveType).toBe('fire');
  });

  it('counts only the HP that was left', () => {
    const m = record([turn(1), move(0), hit(1, 250, 0), faint(1)], { foe: fighter(2, 30) });
    expect(m?.share).toBe(0.3);
  });

  it('gives a clutch final blow every bonus it earns', () => {
    const m = record([turn(4), move(0), hit(1, 50, 0), faint(1)], {
      mine: fighter(1, 20),
      foe: fighter(2, 50),
      standing: [1, 1],
    });
    expect(m).toMatchObject({ ko: true, clutch: true, finalBlow: true, reason: 'clutch' });
    expect(m?.score).toBe(50 + 40 + 15 + 40 + 25);
  });

  it('keeps poison, weather and recoil out of the card', () => {
    expect(
      record([turn(1), move(0), note('nothing'), turn(2), hit(1, 90, 0), faint(1)]),
    ).toBeNull();
    const recoil = record([
      turn(1),
      move(0),
      hit(1, 70, 30),
      hit(0, 40, 60),
      note('mon-1 is hit with recoil!'),
    ]);
    expect(recoil).toMatchObject({ side: 0, hits: 1, share: 0.7 });
  });

  it('shows nothing for a hit a barrier swallowed', () => {
    expect(record([turn(1), move(0), hit(1, 0, 100, { crit: true, effectiveness: 2 })])).toBeNull();
  });

  it('never picks the foe and shows no card after a loss', () => {
    const events = [turn(1), move(1), hit(0, 100, 0), faint(0)];
    expect(record(events)).toBeNull();
    const r = new HighlightRecorder([fighter(1), fighter(2)], [1, 1]);
    r.record([turn(1), move(0), hit(1, 100, 0), faint(1)], () => undefined);
    expect(r.best(1)).toBeNull();
  });

  it('shows the best move of whichever player won a duel', () => {
    const r = new HighlightRecorder([fighter(1), fighter(2)], [1, 1]);
    r.record(
      [turn(1), move(0), hit(1, 80, 20), move(1), hit(0, 100, 0), faint(0)],
      () => undefined,
    );
    expect(r.best(1, 1)).toMatchObject({ side: 1, attacker: { id: 2 }, target: { id: 1 } });
    expect(r.best(1, 0)).toBeNull();
    expect(r.best(0, 0)).toMatchObject({ side: 0 });
  });

  it('takes the newcomer from a switch', () => {
    const r = new HighlightRecorder([fighter(1), fighter(2)], [3, 3]);
    r.record(
      [turn(1), { kind: 'switch', side: 1, name: 'x', text: '' }, move(0), hit(1, 80, 0), faint(1)],
      () => fighter(9, 80),
    );
    expect(r.best(0)).toMatchObject({ target: { id: 9 }, hpBefore: 80, reason: 'knockout' });
  });

  it('prefers the later of two equal moments and ignores small ones', () => {
    const two = record([turn(1), move(0), hit(1, 40, 60), turn(2), move(0), hit(1, 40, 20)], {
      foe: fighter(2),
      mine: fighter(1),
    });
    expect(two?.turn).toBe(2);
    expect(two!.score).toBeGreaterThanOrEqual(WEIGHTS.minScore);
    expect(record([turn(1), move(0), hit(1, 20, 80)])).toBeNull();
  });

  it('names the most telling reason', () => {
    const base = record([turn(1), move(0), hit(1, 100, 0), faint(1)])!;
    expect(base.reason).toBe('one-hit');
    const not = { ...base, hpBefore: 50, clutch: false, comeback: false };
    expect(momentReason({ ...not, comeback: true })).toBe('comeback');
    expect(momentReason({ ...not, finalBlow: true })).toBe('final-blow');
    expect(momentReason({ ...not, ko: false, crit: true })).toBe('critical');
    expect(momentReason({ ...not, ko: false, effectiveness: 2 })).toBe('super');
    expect(momentReason({ ...not, ko: false })).toBe('big-hit');
  });

  it('follows real team battles without touching their events', () => {
    const mon = (id: number): Battler =>
      makeBattler({
        id,
        name: `mon-${id}`,
        moves: [makeMove({ power: 90 }), makeMove({ name: 'u-turn', power: 60, pivot: true })],
      });
    for (let n = 0; n < 40; n++) {
      const tb = new TeamBattle([mon(1), mon(2), mon(3)], [mon(4), mon(5), mon(6)], `h-${n}`);
      const state = (side: SideIndex): FighterState => {
        const s = tb.active(side);
        return {
          fighter: { ...s.battler, sprite: '', moves: s.battler.moves },
          hp: s.currentHp,
          maxHp: s.maxHp,
        };
      };
      const r = new HighlightRecorder([state(0), state(1)], [3, 3]);
      for (let i = 0; i < 200 && !tb.state.finished; i++) {
        const events = tb.mustSwitch(0)
          ? tb.autoForceSwitch(0)
          : tb.mustSwitch(1)
            ? tb.autoForceSwitch(1)
            : tb.takeTurn(tb.chooseAction(0), tb.chooseAction(1));
        const before = JSON.stringify(events);
        r.record(events, (ev) => {
          const snap = tb.switchSnapshot(ev);
          return (
            snap && {
              fighter: { ...snap.battler, sprite: '', moves: snap.battler.moves },
              hp: snap.currentHp,
              maxHp: snap.maxHp,
            }
          );
        });
        expect(JSON.stringify(events)).toBe(before);
      }
      const best = r.best(tb.state.winner!);
      if (best) {
        expect(best.share).toBeGreaterThan(0);
        expect(best.share).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('buildHighlightShare', () => {
  const say = {
    t: (key: string, params: readonly (string | number)[] = []) =>
      params.reduce<string>((text, p, i) => text.replace(`{${i}}`, String(p)), key),
  };
  const moment = record([turn(7), move(0), hit(1, 100, 0, { effectiveness: 2 }), faint(1)])!;
  const names = {
    mode: 'Tournament',
    attacker: 'Alakazam',
    target: 'Gengar',
    move: 'Psychic',
  };

  it('tells what happened', () => {
    expect(buildHighlightShare(moment, names, say).split('\n')).toEqual([
      'PokéVerse Arena · Play of the Battle',
      '⭐ One-hit knockout',
      'Alakazam: Psychic → Gengar',
      '100% of max HP · K.O. · Super effective',
      'Tournament, turn 7',
    ]);
  });

  it('gives away neither Pokémon nor move of the Daily', () => {
    const text = buildHighlightShare(
      moment,
      { ...names, daily: { number: 3, date: '2026-07-03' } },
      say,
    );
    expect(text.split('\n')).toEqual([
      'PokéVerse Arena · Play of the Battle #3 · 2026-07-03',
      '⭐ One-hit knockout',
      'Turn 7',
    ]);
  });
});
