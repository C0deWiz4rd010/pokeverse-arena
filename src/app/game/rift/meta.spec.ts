import {
  EMPTY_RIFT_META,
  FREE_HEROES,
  SETTLED_MOST,
  SHARDS_MOST,
  asRiftMeta,
  type RiftMeta,
} from './meta';

const FULL: RiftMeta = {
  v: 1,
  settled: ['a', 'b'],
  shards: 140,
  runs: 9,
  wins: 2,
  best: 15,
  last: 4,
  won: [25, 4],
  risk: 3,
  seen: {
    boons: ['fire-first', 'rock-passive'],
    items: ['leftovers'],
    foes: [10, 41],
    bosses: ['snorlax'],
  },
  camp: { hp: 1, rerolls: 2, sparks: 3, heroes: [35], packs: [1] },
};

/** Through a save, with some values replaced by anything. */
const load = (change: Record<string, unknown> = {}) =>
  asRiftMeta(JSON.parse(JSON.stringify({ ...FULL, ...change })));

describe('what Rift Hunter keeps between runs', () => {
  it('comes back as it was', () => {
    expect(load()).toEqual(FULL);
    expect(asRiftMeta(JSON.parse(JSON.stringify(EMPTY_RIFT_META)))).toEqual(EMPTY_RIFT_META);
  });

  it('is nothing without its version', () => {
    for (const raw of [null, 7, 'x', [], {}, { ...FULL, v: 2 }]) {
      expect(asRiftMeta(raw)).toBeUndefined();
    }
  });

  it('loses only the field that is damaged or missing', () => {
    for (const key of Object.keys(FULL).filter((one) => one !== 'v') as (keyof RiftMeta)[]) {
      for (const broken of [undefined, null, 'nonsense', -1, 1.5]) {
        const own = { ...FULL, [key]: EMPTY_RIFT_META[key] };
        // Nobody has won more often than played, and a win opens the first level of risk.
        const mended: Partial<RiftMeta> =
          key === 'runs' ? { runs: FULL.wins } : key === 'risk' ? { risk: 1 } : {};
        const expected = { ...own, ...mended };
        expect(load({ [key]: broken }), `${key}: ${String(broken)}`).toEqual(expected);
      }
    }
  });

  it('opens the first level of risk for whoever has won before there were any', () => {
    const old = (wins: number) => load({ risk: undefined, wins, runs: 9 })!.risk;
    expect([old(0), old(1), old(30)]).toEqual([0, 1, 1]);
    // Won in the Daily Run only, which opens nothing: that is what the save says, so it stays.
    expect(load({ risk: 0 })!.risk).toBe(0);
    expect([load({ risk: 5 })!.risk, load({ risk: 6 })!.risk]).toEqual([5, 1]);
  });

  it('keeps what is right in a list', () => {
    const { seen, camp } = load({
      won: [25, 25, 9999, '4', 4],
      seen: { ...FULL.seen, boons: ['fire-first', 'dark-first', 7], bosses: ['mew', 'snorlax'] },
      camp: { ...FULL.camp, hp: 9, heroes: [25, 35, 1], packs: [3, 1] },
    })!;
    expect(seen).toEqual({ ...FULL.seen, boons: ['fire-first'] });
    // The free ones do not have to be bought.
    expect(camp).toEqual({ ...FULL.camp, hp: 0 });
    expect(load({ won: [25, 9999, '4', 4] })!.won).toEqual([25, 4]);
  });

  it('keeps the newest seeds, and no number that nobody can reach', () => {
    const seeds = Array.from({ length: 40 }, (_, n) => `s${n}`);
    const settled = load({ settled: [...seeds, 5, 's39', 'x'.repeat(101)] })!.settled;
    expect(settled).toEqual(seeds.slice(-SETTLED_MOST));
    expect(load({ shards: SHARDS_MOST + 1, best: 16 })).toMatchObject({ shards: 0, best: 0 });
  });

  it('knows the six you can play from the start, Pikachu first', () => {
    expect(FREE_HEROES).toEqual([25, 1, 4, 7, 133, 448]);
  });
});
