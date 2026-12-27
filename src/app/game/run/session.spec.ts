import { describe, expect, it } from 'vitest';
import type { SeededRng } from '../../core/utils/rng';
import { parseSession, startSession, step, type Session } from './session';

type Rolls = readonly number[];
const roll = (state: Rolls, rng: SeededRng): Rolls => [...state, rng.int(1, 1000)];
const asRolls = (raw: unknown): Rolls | null =>
  Array.isArray(raw) && raw.every((n) => typeof n === 'number') ? (raw as Rolls) : null;

const start = (day?: string) =>
  startSession<Rolls>('safari', 'seed-1', (rng) => roll([], rng), { day });

describe('session', () => {
  it('save, load and go on equals never having stopped', () => {
    let straight = start();
    for (let i = 0; i < 10; i++) straight = step(straight, roll);

    let resumed = start();
    for (let i = 0; i < 10; i++) {
      const stored: unknown = JSON.parse(JSON.stringify(resumed));
      resumed = step(parseSession(stored, 'safari', 1, asRolls)!, roll);
    }
    expect(resumed).toEqual(straight);
    expect(new Set(straight.state).size).toBeGreaterThan(5);
  });

  it('leaves the session alone when the action fails', () => {
    const before = start();
    const copy = structuredClone(before);
    expect(() =>
      step(before, (_, rng) => {
        rng.next();
        throw new Error('illegal move');
      }),
    ).toThrow('illegal move');
    expect(before).toEqual(copy);
  });

  it('keeps the day of a scored run and the version', () => {
    const s = startSession<Rolls>('daybook', 'x', () => [], { day: '2026-12-23', v: 2 });
    expect(parseSession(s, 'daybook', 2, asRolls)).toEqual(s);
    expect('day' in start()).toBe(false);
  });

  it('rejects what cannot be resumed', () => {
    const s: Session<Rolls> = start('2026-12-23');
    const bad: unknown[] = [
      null,
      'x',
      { ...s, mode: 'poker' },
      { ...s, v: 2 },
      { ...s, seed: 1 },
      { ...s, rng: -1 },
      { ...s, rng: 1.5 },
      { ...s, day: 'today' },
      // Days that look right, but that no calendar has.
      { ...s, day: '2027-13-45' },
      { ...s, day: '2027-02-30' },
      { ...s, state: {} },
    ];
    for (const raw of bad) expect(parseSession(raw, 'safari', 1, asRolls)).toBeNull();
  });
});
