import { DATA, FAMILY, animal, moveId, order, running } from './hatchery.testing';
import {
  EMPTY_HATCHERY_META,
  MAX_LINEAGE,
  applyRun,
  asHatcheryMeta,
  childrenOf,
  heirOf,
  noteChain,
  peekHatchery,
} from './meta';
import { startHatchery } from './start';
import type { Animal, HatcheryState } from './types';

const SEED = 'hatchery:free:1';
const WISH = moveId('wish');
const child: Animal = {
  ...animal('eevee', 'f', [], { id: 9, gen: 2, nature: 3, from: [133, 25] }),
  ivs: [31, 0, 4, 5, 10, 31],
  moves: [{ id: WISH, links: 3 }],
};
const big = order('eevee', ['wish'], { no: 0, kind: 3, stat: 1 });
const closed = (over: Partial<HatcheryState> = {}): HatcheryState => ({
  ...running([...FAMILY, child], []),
  phase: 'end',
  week: 13,
  closed: true,
  points: 1500,
  heir: 9,
  delivered: [{ order: big, animal: { ...child, id: 8 }, points: 700 }],
  ...over,
});

describe('the heir', () => {
  it('keeps four fifths of every value and starts new chains', () => {
    expect(heirOf(child)).toEqual({
      ...child,
      id: 1,
      gen: 0,
      judged: true,
      ivs: [24, 0, 3, 4, 8, 24],
      moves: [{ id: WISH, links: 1 }],
    });
  });

  it('must have parents', () => {
    expect(heirOf(FAMILY[0])).toBeNull();
  });
});

describe('a finished run', () => {
  it('counts once', () => {
    const once = applyRun(EMPTY_HATCHERY_META, SEED, closed());
    expect(once).toEqual({
      v: 1,
      settled: SEED,
      runs: 1,
      points: 1500,
      best: 1500,
      big: 1,
      bigClean: 1,
      chain: 3,
      heir: heirOf(child),
      lineage: [{ dex: 133, nature: 3, moves: child.moves, from: [133, 25] }],
    });
    expect(applyRun(once, SEED, closed())).toBe(once);
    const twice = applyRun(once, 'hatchery:free:2', closed({ points: 900, heir: null }));
    expect(twice).toMatchObject({ runs: 2, points: 2400, best: 1500, big: 2 });
    // Without a new heir the old one comes along again.
    expect(twice.heir).toEqual(once.heir);
    expect(twice.lineage).toHaveLength(1);
  });

  it('has an heir with new chains, whose family tree keeps the old ones', () => {
    const { heir, lineage } = applyRun(EMPTY_HATCHERY_META, SEED, closed());
    // floor(31 x 4 / 5)
    expect(heir?.ivs[0]).toBe(24);
    expect(heir?.moves).toEqual([{ id: WISH, links: 1 }]);
    expect(lineage[0]?.moves).toEqual([{ id: WISH, links: 3 }]);
  });

  it('takes no heir from a daily run and none who came from outside, whatever the save says', () => {
    const old = applyRun(EMPTY_HATCHERY_META, SEED, closed());
    const wrong: Partial<HatcheryState>[] = [{ weeks: 6, week: 7 }, { heir: 1 }, { heir: 77 }];
    for (const over of wrong) {
      const next = applyRun(old, 'hatchery:free:2', closed(over));
      expect(next).toMatchObject({ runs: 2, points: 3000 });
      expect([next.heir, next.lineage]).toEqual([old.heir, old.lineage]);
    }
  });

  it('is clean without a tip, or with a perfect value', () => {
    const clean = (over: Partial<HatcheryState>) =>
      applyRun(EMPTY_HATCHERY_META, SEED, closed(over)).bigClean;
    expect(clean({ tips: 1 })).toBe(0);
    const perfect = { order: { ...big, stat: 5 as const }, animal: child, points: 700 };
    expect(clean({ tips: 1, delivered: [perfect] })).toBe(1);
    expect(clean({ delivered: [] })).toBe(0);
  });

  it('that was given up leaves only the mark and the chain', () => {
    expect(applyRun(EMPTY_HATCHERY_META, SEED, closed({ closed: false }))).toEqual({
      ...EMPTY_HATCHERY_META,
      settled: SEED,
      chain: 3,
    });
  });

  it('drops the oldest of a long family tree', () => {
    const old = { dex: 1, nature: 0, moves: [], from: [1, 1] as const };
    const meta = { ...EMPTY_HATCHERY_META, lineage: Array(MAX_LINEAGE).fill(old) };
    const { lineage } = applyRun(meta, SEED, closed());
    expect(lineage).toHaveLength(MAX_LINEAGE);
    expect(lineage.at(-1)?.dex).toBe(133);
  });
});

describe('who can become the heir', () => {
  it('is everybody who hatched here and has not left, in a free run', () => {
    expect(childrenOf(closed())).toEqual([child]);
    expect(childrenOf(closed({ stable: FAMILY }))).toEqual([]);
    expect(childrenOf(closed({ weeks: 6 }))).toEqual([]);
  });
});

describe('the longest chain', () => {
  it('is written down at once, and only when it is new', () => {
    const run = running([...FAMILY, child], []);
    const meta = noteChain(EMPTY_HATCHERY_META, run);
    expect(meta.chain).toBe(3);
    expect(noteChain(meta, run)).toBe(meta);
    // Also when whoever had it is gone, or has forgotten the move.
    expect(noteChain(EMPTY_HATCHERY_META, { ...run, stable: [] }).chain).toBe(3);
    // Whoever came from outside has no chain.
    expect(noteChain(EMPTY_HATCHERY_META, running(FAMILY, []))).toBe(EMPTY_HATCHERY_META);
  });
});

describe('the saved progress', () => {
  const meta = applyRun(EMPTY_HATCHERY_META, SEED, closed());

  it('loads as it was', () => {
    expect(asHatcheryMeta(JSON.parse(JSON.stringify(meta)))).toEqual(meta);
    expect(asHatcheryMeta(EMPTY_HATCHERY_META)).toEqual(EMPTY_HATCHERY_META);
  });

  it('is only refused when it is something else', () => {
    for (const raw of [null, 5, [], {}, { v: 2 }]) expect(asHatcheryMeta(raw)).toBeUndefined();
    expect(asHatcheryMeta({ v: 1 })).toEqual(EMPTY_HATCHERY_META);
  });

  it('loses only what is damaged', () => {
    const raw = { ...meta, runs: -4, settled: 7, lineage: [...meta.lineage, { dex: 0 }, 3] };
    expect(asHatcheryMeta(raw)).toEqual({ ...meta, runs: 0, settled: null });
    expect(asHatcheryMeta({ ...meta, lineage: 'x' })?.lineage).toEqual([]);
  });

  it.each<[string, object]>([
    ['line', { dex: 5000 }],
    ['sex', { sex: 'x' }],
    ['nature', { nature: 25 }],
    ['values', { ivs: [1, 2, 3] }],
    ['value', { ivs: [32, 0, 0, 0, 0, 0] }],
    ['moves', { moves: [{ id: 0, links: 1 }] }],
    ['number of moves', { moves: [1, 2, 3, 4, 5].map((id) => ({ id, links: 1 })) }],
    ['twin moves', { moves: [1, 1].map((id) => ({ id, links: 1 })) }],
    ['parents', { from: null }],
  ])('has no heir with a wrong %s', (_, over) => {
    const loaded = asHatcheryMeta({ ...meta, heir: { ...meta.heir!, ...over } });
    expect(loaded).toEqual({ ...meta, heir: null });
  });

  it('makes no heir stronger than the rules', () => {
    const cheat = { ...meta.heir!, id: 700, gen: 9, judged: false, moves: [{ id: 5, links: 90 }] };
    expect(asHatcheryMeta({ ...meta, heir: cheat })?.heir).toMatchObject({
      id: 1,
      gen: 0,
      judged: true,
      moves: [{ id: 5, links: 1 }],
    });
  });
});

describe('a glance at the save', () => {
  const save = (state: Partial<HatcheryState> | null, over: object = {}) => ({
    v: 1,
    mode: 'hatchery',
    seed: SEED,
    day: null,
    state,
    ...over,
  });
  const run = running(FAMILY, [], { week: 4, points: 300 });

  it('says week and points', () => {
    expect(peekHatchery(null, save(run))).toEqual({ day: null, week: 4, weeks: 12, points: 300 });
    const daily = save({ ...run, weeks: 6 }, { day: '2027-01-15' });
    expect(peekHatchery(null, daily)).toMatchObject({ day: '2027-01-15', weeks: 6 });
  });

  it('knows the first choice and the closing day', () => {
    const start = startHatchery(SEED, { weeks: 12 }, DATA);
    expect(peekHatchery(null, save(start))?.week).toBe(0);
    expect(peekHatchery(null, save({ ...run, phase: 'closing', week: 13 }))?.week).toBe(13);
  });

  it('shows nothing that the page would refuse', () => {
    for (const raw of [
      null,
      save(null),
      save(run, { mode: 'poker' }),
      save(run, { v: 2 }),
      save(run, { seed: 5 }),
      save({ ...run, phase: 'end' }),
      save({ ...run, phase: 'closing' }),
      save({ ...run, week: 13 }),
      save({ ...run, week: 0 }),
      save({ ...run, points: 20_001 }),
      save({ ...run, weeks: 7 as 6 }),
    ])
      expect(peekHatchery(null, raw)).toBeNull();
    expect(peekHatchery({ settled: SEED }, save(run))).toBeNull();
    expect(peekHatchery({ settled: 'other' }, save(run))).not.toBeNull();
  });
});
