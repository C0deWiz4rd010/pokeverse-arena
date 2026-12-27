import { ROOMS } from './map';
import { EMPTY_RIFT_META, SEED_MOST } from './meta';
import { PEEK_ROOMS, PEEK_SEED, peekRift, peekRiftRecord } from './peek';

describe('what the Play page reads of Rift Hunter', () => {
  const run = (state: object, more: object = {}) => ({
    ...{ v: 1, mode: 'rift', seed: 'a', rng: 1 },
    state: { phase: 'room', room: 4, ...state },
    ...more,
  });

  it('knows as many rooms as the game has, and the same seeds', () => {
    expect([PEEK_ROOMS, PEEK_SEED]).toEqual([ROOMS, SEED_MOST]);
  });

  it('counts the rooms of an open run from 1', () => {
    expect(peekRift(null, run({}))).toBe(5);
    expect(peekRift(EMPTY_RIFT_META, run({ phase: 'shop', room: 0 }))).toBe(1);
    expect(peekRift(EMPTY_RIFT_META, run({ room: 14 }))).toBe(15);
  });

  it('shows no run that is over or counted already', () => {
    expect(peekRift(null, run({ phase: 'end' }))).toBeNull();
    expect(peekRift({ ...EMPTY_RIFT_META, settled: ['b', 'a'] }, run({}))).toBeNull();
  });

  it.each([
    ['nothing', null],
    ['a run of another mode', run({}, { mode: 'poker' })],
    ['a newer save', run({}, { v: 2 })],
    ['no seed', run({}, { seed: 7 })],
    ['a seed that is far too long', run({}, { seed: 'a'.repeat(PEEK_SEED + 1) })],
    ['no state', run({}, { state: 'x' })],
    ['an unknown phase', run({ phase: 'toString' })],
    ['a room that does not exist', run({ room: 15 })],
    ['a broken room', run({ room: -1 })],
  ])('makes nothing of %s', (_, raw) => {
    expect(peekRift('x', raw)).toBeNull();
  });

  it('reads the record, and nothing from a damaged one', () => {
    expect(peekRiftRecord({ ...EMPTY_RIFT_META, best: 8, wins: 2 })).toEqual({ best: 8, wins: 2 });
    for (const raw of [null, { v: 2, best: 8 }, { v: 1, best: 99, wins: 'x' }]) {
      expect(peekRiftRecord(raw)).toEqual({ best: 0, wins: 0 });
    }
  });
});
