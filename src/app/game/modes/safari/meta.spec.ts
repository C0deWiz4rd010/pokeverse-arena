import { speciesOf } from './areas';
import {
  EMPTY_SAFARI_META,
  addToBook,
  applyRun,
  asSafariMeta,
  markComplete,
  peekSafari,
} from './meta';
import { SHIPPED, TINY, stateOf } from './safari.testing';
import { parseSafariState } from './state';
import type { Catch, SafariMeta, SafariState } from './types';

const caught = (a: number, ...ids: number[]): Catch[] => ids.map((id) => ({ id, p: 30, a }));
const over = (change: Partial<SafariState> = {}) => stateOf({ phase: 'end', ...change });
const record = (meta: SafariMeta, seed: string, run: SafariState) =>
  applyRun(meta, seed, run, TINY);

describe('the book', () => {
  it('keeps each species of an area once, sorted', () => {
    const meta = addToBook(EMPTY_SAFARI_META, [...caught(1, 25, 16, 25), ...caught(3, 25)], TINY);
    expect(meta.book).toEqual({ 1: [16, 25], 3: [25] });
    expect(meta.complete).toEqual([]);
  });

  it('gives the same object back when there is nothing new', () => {
    const meta = addToBook(EMPTY_SAFARI_META, caught(1, 25), TINY);
    expect(addToBook(meta, caught(1, 25), TINY)).toBe(meta);
    expect(addToBook(meta, [], TINY)).toBe(meta);
  });

  it('notices once that an area is complete, also when the data came later', () => {
    const all = caught(3, 25, 150);
    const blind = addToBook(EMPTY_SAFARI_META, all, null);
    expect(blind.complete).toEqual([]);
    const meta = addToBook(blind, all, TINY);
    expect(meta.complete).toEqual([3]);
    expect(addToBook(meta, all, TINY)).toBe(meta);
  });

  it('completes an area that was filled without its file, once the file is there', () => {
    const blind = addToBook(EMPTY_SAFARI_META, [...caught(3, 25, 150), ...caught(1, 25)], null);
    const meta = markComplete(blind, TINY);
    expect(meta).toEqual({ ...blind, complete: [3] });
    expect(markComplete(meta, TINY)).toBe(meta);
    // What is complete stays so, whatever the file says now.
    const old = { ...EMPTY_SAFARI_META, complete: [1] };
    expect(markComplete(old, TINY)).toBe(old);
  });

  it('takes catches of an area that a newer file no longer has', () => {
    const meta = addToBook(EMPTY_SAFARI_META, caught(99, 25), TINY);
    expect(meta.book).toEqual({ 99: [25] });
  });

  it('has room for every shipped area with all species, in less than 22 kB', () => {
    let meta = EMPTY_SAFARI_META;
    for (const region of SHIPPED) {
      const all = region.areas.flatMap((area) => caught(area.id, ...speciesOf(area)));
      meta = addToBook(meta, all, region);
    }
    expect(meta.complete).toHaveLength(387);
    expect(asSafariMeta(JSON.parse(JSON.stringify(meta)))).toEqual(meta);
    expect(JSON.stringify(meta).length).toBeLessThan(22_000);
  });
});

describe('a recorded run', () => {
  it('counts its stars, points and species', () => {
    const run = over({ banked: 700, done: caught(1, 16), scares: 1 });
    expect(record(EMPTY_SAFARI_META, 'a', run)).toEqual({
      ...EMPTY_SAFARI_META,
      settled: 'a',
      runs: 1,
      stars: 2,
      best: 700,
      rank: 2,
      calm: 0,
      book: { 1: [16] },
    });
  });

  it('counts once, whether settled or given up first', () => {
    const run = over({ banked: 900 });
    const meta = record(EMPTY_SAFARI_META, 'a', run);
    expect(record(meta, 'a', run)).toBe(meta);
    const sealed = record(EMPTY_SAFARI_META, 'a', stateOf({ banked: 900 }));
    expect(record(sealed, 'a', run)).toBe(sealed);
    expect(record(meta, 'b', run).runs).toBe(2);
  });

  it('that was given up only leaves its safe species', () => {
    const run = stateOf({ banked: 900, done: caught(1, 16), bag: caught(1, 25) });
    expect(record(EMPTY_SAFARI_META, 'a', run)).toEqual({
      ...EMPTY_SAFARI_META,
      settled: 'a',
      book: { 1: [16] },
    });
  });

  it('opens the next rank with 2 stars on the highest open one, up to rank 5', () => {
    const at = (rank: SafariMeta['rank']): SafariMeta => ({ ...EMPTY_SAFARI_META, rank });
    expect(record(at(1), 'a', over({ banked: 649 })).rank).toBe(1);
    expect(record(at(1), 'a', over({ banked: 650 })).rank).toBe(2);
    expect(record(at(3), 'a', over({ banked: 900, rank: 2 })).rank).toBe(3);
    expect(record(at(3), 'a', over({ banked: 900, rank: 3 })).rank).toBe(4);
    expect(record(at(5), 'a', over({ banked: 900, rank: 5 })).rank).toBe(5);
  });

  it('is calm with a star and without a scare', () => {
    expect(record(EMPTY_SAFARI_META, 'a', over({ banked: 400 })).calm).toBe(1);
    expect(record(EMPTY_SAFARI_META, 'a', over({ banked: 399 })).calm).toBe(0);
    expect(record(EMPTY_SAFARI_META, 'a', over({ banked: 400, scares: 1 })).calm).toBe(0);
  });
});

describe('the stored progress', () => {
  it('keeps the good fields of a damaged one', () => {
    const raw = {
      v: 1,
      settled: 5,
      runs: 3,
      stars: -1,
      best: 'x',
      rank: 3,
      pick: 9,
      calm: 2,
      book: { 1: [16, 16, 'x', 1026, 25], 2: 'x', x: [1], 3: [] },
      complete: [1, 'x', 1],
    };
    expect(asSafariMeta(raw)).toEqual({
      v: 1,
      settled: null,
      runs: 3,
      stars: 0,
      best: 0,
      rank: 3,
      pick: 3,
      calm: 2,
      looked: false,
      book: { 1: [16, 25] },
      complete: [1],
    });
    expect(asSafariMeta({ v: 1 })).toEqual(EMPTY_SAFARI_META);
    expect(asSafariMeta({ v: 1, looked: true })!.looked).toBe(true);
    expect(asSafariMeta({ v: 1, looked: 'yes' })!.looked).toBe(false);
    expect(asSafariMeta({ v: 1, rank: 9 })).toMatchObject({ rank: 5, pick: 1 });
  });

  it('is limited in size', () => {
    const ids = Array.from({ length: 100 }, (_, i) => i + 1);
    const areas = Array.from({ length: 700 }, (_, i) => i + 1);
    const book = Object.fromEntries(areas.map((id) => [id, ids]));
    const meta = asSafariMeta({ v: 1, book, complete: areas })!;
    expect(Object.keys(meta.book)).toHaveLength(600);
    expect(meta.book['1']).toHaveLength(60);
    expect(meta.complete).toHaveLength(600);
  });

  it('is refused in another version or shape', () => {
    for (const raw of [null, [], 'x', {}, { v: 2 }]) expect(asSafariMeta(raw)).toBeUndefined();
  });
});

describe('the glance at the open run', () => {
  const run = (over: object = {}, state: object = {}) => ({
    v: 1,
    mode: 'safari',
    seed: 'safari:free:a',
    rng: 1,
    state: { ...stateOf({ steps: 12, balls: 9, banked: 240 }), ...state },
    ...over,
  });

  it('shows where it stands', () => {
    const shown = { region: 'johto', day: null, steps: 12, balls: 9, points: 240 };
    expect(peekSafari(null, run())).toEqual(shown);
    expect(peekSafari(EMPTY_SAFARI_META, run({ day: '2027-01-15' }))).toEqual({
      ...shown,
      day: '2027-01-15',
    });
  });

  it('shows nothing for a run that is over, recorded, damaged or of another mode', () => {
    expect(peekSafari(null, run({}, { phase: 'end' }))).toBeNull();
    expect(peekSafari({ v: 1, settled: 'safari:free:a' }, run())).toBeNull();
    for (const raw of [null, {}, run({ mode: 'poker' }), run({ v: 2 }), run({ state: 1 })]) {
      expect(peekSafari(null, raw)).toBeNull();
    }
    expect(peekSafari(null, run({}, { region: 'paldea' }))).toBeNull();
    expect(peekSafari(null, run({}, { steps: 'x' }))).toBeNull();
  });

  // The page shows an empty board then, so Play must not offer to continue.
  it.each([{ steps: 99 }, { steps: 0 }, { balls: 23 }, { banked: 20_001 }, { phase: 'meet' }])(
    'does not offer a run that the page refuses as damaged: %o',
    (damage) => {
      const raw = run({}, damage);
      expect(parseSafariState(raw.state)).toBeNull();
      expect(peekSafari(null, raw)).toBeNull();
    },
  );

  it('offers a run on its last step while a Pokémon is there', () => {
    const meet = { id: 25, level: 5, throws: 0, baited: false };
    const raw = run({}, { steps: 0, phase: 'meet', meet });
    expect(peekSafari(null, raw)).toMatchObject({ steps: 0 });
  });
});
