import { describe, expect, it } from 'vitest';
import { createRival, recordRivalMeeting } from '../tournament/rival';
import {
  MAX_ALL_CHARS,
  MAX_CAPSULE_CHARS,
  MAX_NAME,
  admit,
  asCapsuleMeta,
  cleanName,
  fileNameOf,
  hasProgress,
  newestFirst,
  sizeOf,
  type CapsuleKind,
  type CapsuleMeta,
} from './capsules';

const cap = (id: string, kind: CapsuleKind, createdAt: number, size = 10): CapsuleMeta => ({
  id,
  name: '',
  kind,
  createdAt,
  size,
});
const five = [1, 2, 3, 4, 5].map((n) => cap(`m${n}`, 'mine', n));
const three = [1, 2, 3].map((n) => cap(`a${n}`, 'auto', n));

describe('save capsules', () => {
  it('cleans a typed name', () => {
    expect(cleanName('  Before \n the   Elite Four ')).toBe('Before the Elite Four');
    expect(cleanName('a\u202eb\u0000c')).toBe('abc');
    expect(cleanName('   ')).toBe('');
    expect(cleanName('\u200d')).toBe('');
    expect(cleanName('x'.repeat(500))).toHaveLength(MAX_NAME);
    // An emoji is never cut in half.
    expect(cleanName('x'.repeat(MAX_NAME - 1) + '😀')).toBe('x'.repeat(MAX_NAME - 1));
  });

  it('names the file after the day and what fits of the name', () => {
    // Local time, like the list: not the day before in UTC.
    const createdAt = new Date(2026, 11, 24, 0, 30).getTime();
    expect(fileNameOf({ name: '', createdAt })).toBe('pokeverse-capsule-2026-12-24.json');
    expect(fileNameOf({ name: 'Vor der Höhle!', createdAt })).toBe(
      'pokeverse-capsule-2026-12-24-Vor-der-Höhle.json',
    );
    expect(fileNameOf({ name: '../a:b\\😀', createdAt })).toBe(
      'pokeverse-capsule-2026-12-24-a-b.json',
    );
    // A damaged row may hold any number.
    expect(fileNameOf({ name: '', createdAt: 1e300 })).toBe('pokeverse-capsule.json');
  });

  it('measures the values', () => {
    expect(sizeOf({ a: '123', b: '4' })).toBe(4);
    expect(sizeOf({})).toBe(0);
  });

  it('tells start values from progress', () => {
    const wrap = (data: unknown) => JSON.stringify({ v: 1, data });
    const rival = createRival(() => 0.5);
    expect(hasProgress({})).toBe(false);
    expect(
      hasProgress({
        'pv:achievements:seen': wrap([]),
        'pv:tournaments:stats': wrap({ runs: 0, titles: 0 }),
        'pv:tournaments:rival': wrap(rival),
        'pv:arena:champion': wrap(false),
        'arena:coins': '0',
      }),
    ).toBe(false);
    for (const [key, value] of [
      ['pv:achievements:seen', wrap(['first-badge'])],
      ['pv:tournaments:stats', wrap({ runs: 0, titles: 0, matchWins: 1 })],
      ['pv:tournaments:rival', wrap(recordRivalMeeting(rival, false))],
      ['pv:tournaments:rival', wrap('odd')],
      ['pv:rpg:save', '{"v":1,"da'],
      ['arena:coins', '5'],
    ] as const)
      expect(hasProgress({ [key]: value }), `${key} ${value}`).toBe(true);
  });

  it('keeps five own capsules and never removes one for a new one', () => {
    const mine = { kind: 'mine', size: 10 } as const;
    expect(admit([...five.slice(1), ...three], mine)).toEqual({ result: 'ok', drop: [] });
    expect(admit([...five, ...three], mine)).toEqual({ result: 'full' });
  });

  it('keeps the newest three safety copies', () => {
    const auto = { kind: 'auto', size: 10 } as const;
    expect(admit(five, auto)).toEqual({ result: 'ok', drop: [] });
    expect(admit([...five, ...three.slice(1)], auto)).toEqual({ result: 'ok', drop: [] });
    expect(admit([...five, ...three], auto)).toEqual({ result: 'ok', drop: ['a1'] });
  });

  it('does not drop the safety copy that is being brought back', () => {
    expect(admit(three, { kind: 'auto', size: 10 }, 'a1')).toEqual({ result: 'ok', drop: ['a2'] });
  });

  it('respects the size limits, making room only with safety copies', () => {
    expect(admit([], { kind: 'mine', size: MAX_CAPSULE_CHARS + 1 })).toEqual({ result: 'too-big' });
    const big = MAX_ALL_CHARS - 10;
    expect(admit([cap('m', 'mine', 1, big)], { kind: 'mine', size: 11 }).result).toBe('full');
    expect(admit([cap('m', 'mine', 1, big)], { kind: 'auto', size: 11 }).result).toBe('full');
    expect(admit([cap('a', 'auto', 1, big)], { kind: 'auto', size: 11 })).toEqual({
      result: 'ok',
      drop: ['a'],
    });
    expect(admit([cap('a', 'auto', 1, big)], { kind: 'auto', size: 11 }, 'a').result).toBe('full');
  });

  it('sorts the newest first', () => {
    expect(newestFirst(three).map((c) => c.id)).toEqual(['a3', 'a2', 'a1']);
  });

  it('still lists a damaged row, so that it can be deleted', () => {
    expect(asCapsuleMeta({ id: 'x', name: 5, kind: 'odd', createdAt: 'y', size: -1 })).toEqual({
      id: 'x',
      name: '',
      kind: 'mine',
      createdAt: 0,
      size: 0,
    });
    const auto = { ...cap('a', 'auto', 1), reason: 'restore' };
    expect(asCapsuleMeta(auto)).toEqual(auto);
    for (const reason of ['import', 'reset'])
      expect(asCapsuleMeta({ ...auto, reason })).toHaveProperty('reason', reason);
    expect(asCapsuleMeta({ ...auto, reason: 'unknown' })).not.toHaveProperty('reason');
    expect(asCapsuleMeta({ name: 'no id' })).toBeUndefined();
    expect(asCapsuleMeta(null)).toBeUndefined();
  });
});
