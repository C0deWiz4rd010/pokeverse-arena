import {
  CAMP_ITEMS,
  COMFORTS,
  affordable,
  buyItem,
  hasItem,
  refusalOf,
  type CampItem,
} from './camp';
import { KITS } from './data/kits';
import { ITEM_IDS } from './items';
import { CAMP_HEROES, EMPTY_RIFT_META, FREE_HEROES, asRiftMeta, type RiftMeta } from './meta';
import { START_ITEMS } from './offers';
import { FIRST_PRICE, PACK_ITEMS, heroesOf, ownedCount, perksOf } from './perks';
import { newRun, reduceRun, rerollPrice } from './run';
import { NO_HELP } from './help';
import type { RiftState } from './types';

const TOTAL = 840;
const withShards = (shards: number, change: Partial<RiftMeta> = {}): RiftMeta => ({
  ...EMPTY_RIFT_META,
  shards,
  ...change,
});
const find = (kind: CampItem['kind'], n: number): CampItem =>
  CAMP_ITEMS.find((item) => item.kind === kind && item.n === n)!;
const bought = (meta: RiftMeta, item: CampItem): RiftMeta => {
  const after = buyItem(meta, item);
  if (typeof after === 'string') throw new Error(`${item.kind} ${item.n}: ${after}`);
  return after;
};
/** What a reload makes of it. */
const reloaded = (meta: RiftMeta) => asRiftMeta(JSON.parse(JSON.stringify(meta)));
const run = (meta: RiftMeta): RiftState =>
  newRun({ species: 25, risk: 0, assist: NO_HELP, perks: perksOf(meta.camp), daily: false });
const full = () => CAMP_ITEMS.reduce(bought, withShards(TOTAL));

describe('the camp', () => {
  it('sells 23 things for 840 shards, and then there is nothing more', () => {
    expect(CAMP_ITEMS).toHaveLength(23);
    expect(CAMP_ITEMS.reduce((sum, { price }) => sum + price, 0)).toBe(TOTAL);
    expect(new Set(CAMP_ITEMS.map(({ kind, n }) => `${kind} ${n}`)).size).toBe(23);
    expect(Math.min(...CAMP_ITEMS.map(({ price }) => price))).toBe(FIRST_PRICE);
    const of = (kind: string) => CAMP_ITEMS.filter((item) => item.kind === kind);
    expect(of('hero').map(({ price }) => price)).toEqual(Array(12).fill(30));
    expect(of('pack').map(({ price }) => price)).toEqual([60, 60]);
    for (const comfort of COMFORTS) {
      expect(of(comfort).map(({ n, price }) => [n, price])).toEqual([
        [1, 20],
        [2, 40],
        [3, 60],
      ]);
    }
  });

  it('has the eighteen Pokémon and eight items, together with those everybody has', () => {
    expect(new Set([...FREE_HEROES, ...CAMP_HEROES])).toEqual(
      new Set(KITS.map(({ species }) => species)),
    );
    const packed = Object.values(PACK_ITEMS).flat();
    expect(packed).toHaveLength(4);
    expect(new Set([...START_ITEMS, ...packed])).toEqual(new Set(ITEM_IDS));
  });

  it('is bought out with exactly 840 shards, in either direction', () => {
    const later = [...CAMP_ITEMS].reverse();
    // A higher level waits for the lower one, so more than one round is needed.
    let meta = withShards(TOTAL);
    for (let round = 0; round < 3; round++) {
      for (const item of later) if (!refusalOf(meta, item)) meta = bought(meta, item);
    }
    for (const all of [full(), meta]) {
      expect(all.shards).toBe(0);
      expect(ownedCount(all.camp)).toBe(23);
      expect(affordable({ ...all, shards: 9999 })).toEqual([]);
      expect(reloaded(all)).toEqual(all);
    }
    expect(meta).toEqual(full());
  });

  it.each(CAMP_ITEMS.map((item) => [`${item.kind} ${item.n}`, item] as const))(
    '%s costs its price and changes nothing else',
    (_, item) => {
      const { kind, n, price } = item;
      const isComfort = kind !== 'hero' && kind !== 'pack';
      const camp = { ...EMPTY_RIFT_META.camp, ...(isComfort && { [kind]: n - 1 }) };
      const before = withShards(price, { runs: 3, wins: 1, last: 4, camp });
      expect(hasItem(camp, item)).toBe(false);
      const after = bought(before, item);
      expect(hasItem(after.camp, item)).toBe(true);
      const count = (own: RiftMeta['camp']) => CAMP_ITEMS.filter((one) => hasItem(own, one)).length;
      expect(ownedCount(after.camp)).toBe(count(after.camp));
      expect(ownedCount(after.camp)).toBe(ownedCount(camp) + 1);
      expect(after).toEqual({ ...before, shards: 0, camp: after.camp });
      expect(reloaded(after)).toEqual(after);
      // One shard too few, and the same thing a second time.
      expect(buyItem({ ...before, shards: price - 1 }, item)).toBe('shards');
      expect(buyItem({ ...after, shards: 9999 }, item)).toBe('owned');
    },
  );

  it('sells the levels of a comfort one after the other', () => {
    for (const kind of COMFORTS) {
      let meta = withShards(120);
      expect(buyItem(meta, find(kind, 2))).toBe('order');
      expect(buyItem(meta, find(kind, 3))).toBe('order');
      meta = bought(meta, find(kind, 1));
      expect(buyItem(meta, find(kind, 3))).toBe('order');
      meta = bought(bought(meta, find(kind, 2)), find(kind, 3));
      expect(meta.shards).toBe(0);
      expect(buyItem(meta, find(kind, 1))).toBe('owned');
    }
  });

  it('knows what the shards are enough for', () => {
    const kinds = (shards: number) => new Set(affordable(withShards(shards)).map((x) => x.kind));
    expect(kinds(19).size).toBe(0);
    expect(kinds(20)).toEqual(new Set(COMFORTS));
    expect(kinds(30)).toEqual(new Set([...COMFORTS, 'hero']));
    expect(kinds(60).size).toBe(5);
  });

  it('keeps a Pokémon when anything around it is damaged', () => {
    const own = bought(withShards(30), find('hero', 94));
    const damaged = { ...own, shards: 'x', seen: 7, last: null, won: {}, settled: 0 };
    const camp = { ...own.camp, hp: 'three', rerolls: -1, sparks: null, packs: 'all' };
    expect(asRiftMeta({ ...damaged, camp })!.camp).toEqual(own.camp);
    expect(asRiftMeta({ ...own, camp: { heroes: ['94', 94, null, 94] } })!.camp.heroes).toEqual([
      94,
    ]);
  });

  it('puts bought Pokémon behind the free ones, in the same order whenever they came', () => {
    const [a, b] = [find('hero', 94), find('hero', 473)];
    const one = bought(bought(withShards(60), a), b);
    expect(heroesOf(one.camp)).toEqual(heroesOf(bought(bought(withShards(60), b), a).camp));
    expect(heroesOf(EMPTY_RIFT_META.camp)).toEqual(FREE_HEROES);
    expect(heroesOf(full().camp)).toHaveLength(18);
  });
});

describe('a run with things from the camp', () => {
  it('begins with 5 % more HP and 10 more Sparks for each level', () => {
    const [none, all] = [run(EMPTY_RIFT_META), run(full())];
    expect([none.sparks, all.sparks]).toEqual([0, 30]);
    expect(all.hp / none.hp).toBeCloseTo(1.15, 1);
    let meta = withShards(TOTAL);
    let { hp } = none;
    for (const n of [1, 2, 3]) {
      meta = bought(meta, find('hp', n));
      expect(run(meta).hp).toBeGreaterThan(hp);
      hp = run(meta).hp;
    }
  });

  it('gets so many new offers for nothing, and then they cost as always', () => {
    let state: RiftState = { ...run(full()), phase: 'offer' };
    for (const _ of [1, 2, 3]) {
      expect(rerollPrice(state)).toBe(0);
      state = reduceRun(state, { t: 'reroll' }, 'a');
    }
    expect(state).toMatchObject({ rerolled: 3, sparks: 30 });
    expect(rerollPrice(state)).toBe(10);
    expect(rerollPrice({ ...run(EMPTY_RIFT_META), phase: 'offer' })).toBe(10);
  });

  it('gets the items of a pack, and only those', () => {
    const one = bought(withShards(60), find('pack', 2));
    expect(perksOf(one.camp)).toEqual({
      hp: 0,
      rerolls: 0,
      sparks: 0,
      items: ['scope-lens', 'metronome'],
    });
    expect(perksOf(full().camp).items).toHaveLength(4);
  });
});
