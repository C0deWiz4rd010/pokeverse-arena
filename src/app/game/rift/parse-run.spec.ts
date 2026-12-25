import { FAMILIES } from './boons';
import { buildMap } from './map';
import { fitToSeed, parseRun } from './parse-run';
import { COUNT_MOST, maxHpOf, newRun, reduceRun } from './run';
import type { FamilyId, RiftState } from './types';

const NO_HELP = { tempo: 100, warnPct: 100, damagePct: 100 } as const;
const FRESH = newRun({
  species: 25,
  risk: 1,
  assist: NO_HELP,
  perks: { hp: 1, rerolls: 2, sparks: 1, items: ['life-orb'] },
  daily: false,
});

/** A save of this state with some values replaced by anything. */
const load = (change: Record<string, unknown> = {}, base: RiftState = FRESH): RiftState | null =>
  parseRun(JSON.parse(JSON.stringify({ ...base, ...change })));
/** Somewhere in the third room of the second zone. */
const SHOP: RiftState = {
  ...FRESH,
  phase: 'shop',
  room: 7,
  path: [0, 1, 0, 1, 0, 0, 1, 1],
  shards: 24,
  rev: 40,
};

describe('a saved run', () => {
  it('comes back as it was', () => {
    expect(load()).toEqual(FRESH);
    expect(load({}, SHOP)).toEqual(SHOP);
  });

  it.each([null, undefined, 0, 'run', [], [FRESH], true, () => 1])('is not %s', (raw) => {
    expect(parseRun(raw)).toBeNull();
  });

  it('forgets fields nobody knows', () => {
    expect(load({ cheat: true })).toEqual(FRESH);
  });
});

describe('where you are has to be right', () => {
  it.each<[string, Record<string, unknown>]>([
    ['no phase', { phase: undefined }],
    ['an unknown phase', { phase: 'bonus' }],
    ['no path', { path: null }],
    ['an empty path', { path: [], room: -1 }],
    ['a path that is too short', { room: 1 }],
    ['a path that is too long', { path: [0, 0] }],
    ['a door that is not there', { room: 1, path: [0, 2] }],
    ['a second door where there is one', { room: 0, path: [1] }],
    ['a door that is no number', { room: 1, path: [0, '1'] }],
    ['half a door', { room: 1, path: [0, 0.5] }],
    ['a room behind the last one', { room: 15, path: Array.from({ length: 16 }, () => 0) }],
    ['a room that is no number', { room: '0' }],
    ['an unknown Pokémon', { species: 9999 }],
    ['no Pokémon', { species: null }],
    ['a fight in a special room', { room: 2, path: [0, 0, 0], phase: 'room' }],
    ['a trader in a fight', { phase: 'shop' }],
    ['a rest in a fight', { phase: 'rest' }],
    ['a riddle in a fight', { phase: 'riddle' }],
    ['doors before the boss', { phase: 'fork', room: 3, path: [0, 0, 0, 0] }],
    ['doors after the boss', { phase: 'fork', room: 4, path: [0, 0, 0, 0, 0] }],
    ['an offer after the last boss', { phase: 'offer', room: 14, path: Array(15).fill(0) }],
    ['doors after the last boss', { phase: 'fork', room: 14, path: Array(15).fill(0) }],
  ])('%s is no run', (_, change) => {
    expect(load(change)).toBeNull();
  });
});

describe('the rest is repaired', () => {
  it('drops unknown and double boons and items', () => {
    const boons = [
      { id: 'fire-first', rank: 2 },
      { id: 'dark-first', rank: 1 },
      { id: 'fire-first', rank: 1 },
      { id: 'ice-dodge', rank: 7 },
      'ice-first',
      null,
    ];
    const items = ['leftovers', 'leftovers', 'master-ball', 3, 'metronome'];
    expect(load({ build: { boons, items } })!.build).toEqual({
      boons: [
        { id: 'fire-first', rank: 2 },
        { id: 'ice-dodge', rank: 1 },
      ],
      items: ['leftovers', 'metronome'],
    });
  });

  it('holds at most four items', () => {
    const items = ['life-orb', 'leftovers', 'scope-lens', 'focus-sash', 'quick-claw'];
    expect(load({ build: { boons: [], items } })!.build.items).toEqual(items.slice(0, 4));
  });

  it.each<[string, unknown, number]>([
    ['hp', 0, 1],
    ['hp', -4, 1],
    ['hp', 'full', 1],
    ['hp', 1e6, maxHpOf(SHOP)],
    ['sparks', -1, 0],
    ['sparks', 1e6, 10 + 10 + 20 + 10 + 20 + 30 + 10 + 20 + 10],
    ['shards', 0, 2 + 2 + 2 + 10 + 2 + 2],
    ['shards', 1e6, 2 + 4 + 4 + 10 + 2 + 4],
    ['rev', 0, 7],
    ['rev', 1e300, 7],
    ['rev', COUNT_MOST + 1, 7],
    ['rerolled', 1e9, 2 + 14],
    ['roomRestarts', 3, 0],
    ['ticks', 1e300, COUNT_MOST],
    ['kills', null, 0],
    ['restarts', 2.5, 0],
    ['risk', 9, 0],
  ])('%s %s becomes %i', (field, value, expected) => {
    expect(load({ [field]: value }, SHOP)).toEqual({ ...SHOP, [field]: expected });
  });

  it('counts on after a rev nobody can reach, so that the newer save still wins', () => {
    const s = load({ rev: 1e300 })!;
    const next = reduceRun(s, { t: 'cleared', hp: 9, revived: false, ticks: 1, kills: 1 }, 'a');
    expect(load({}, next)!.rev).toBeGreaterThan(s.rev);
    expect(load({}, next)).toEqual(next);
  });

  it('new offers count only where there are cards', () => {
    expect(load({ rerolled: 3 })!.rerolled).toBe(0);
    expect(load({ phase: 'offer', rerolled: 3 })!.rerolled).toBe(3);
  });

  it('nobody is defeated in a run that goes on, and nobody has won before the end', () => {
    expect(load({ won: true })).toEqual(FRESH);
    expect(load({ phase: 'end', won: true, hp: 0 })).toMatchObject({ won: false, hp: 0 });
    const last = { phase: 'end', room: 14, path: Array(15).fill(0), won: true, hp: 0 };
    expect(load(last)).toMatchObject({ won: true, hp: 1 });
  });

  it('a Daily Run that goes on was started again at most twice in a room', () => {
    const often = { restarts: 9, roomRestarts: 9 };
    expect(load(often)!.roomRestarts).toBe(9);
    expect(load({ ...often, daily: true })!.roomRestarts).toBe(2);
    expect(load({ ...often, daily: true, phase: 'end' })!.roomRestarts).toBe(3);
    expect(load({ restarts: 1, roomRestarts: 2 })!.roomRestarts).toBe(1);
  });

  it('help that does not exist is none, and what is on now has been used', () => {
    const assist = { tempo: 85, warnPct: 999, damagePct: 40 };
    const s = load({ assist, eased: { tempo: 70, warnPct: 130 } })!;
    expect(s.assist).toEqual({ tempo: 85, warnPct: 100, damagePct: 40 });
    expect(s.eased).toEqual({ tempo: 70, warnPct: 130, damagePct: 40 });
  });

  it('comforts and parts that are missing are none', () => {
    const s = load({ perks: 7, build: null, assist: [], eased: undefined })!;
    expect(s.perks).toEqual({ hp: 0, rerolls: 0, sparks: 0, items: [] });
    expect(s.build).toEqual({ boons: [], items: [] });
    expect(s.assist).toEqual(NO_HELP);
    expect(load({ perks: { hp: 9, rerolls: '1', sparks: -1, items: 'all' } })!.perks).toEqual(
      s.perks,
    );
  });
});

describe('the seed', () => {
  const SEED = 'fits';
  const map = buildMap(SEED);
  const [near, far] = map.doors[2]!;
  const absent = (['shop', 'rest', 'riddle'] as const).find((one) => one !== near && one !== far)!;
  const at = (change: Partial<RiftState>): RiftState | null =>
    fitToSeed({ ...FRESH, ...change }, SEED);
  const fits = (change: Partial<RiftState>): boolean => at(change) !== null;
  const shardsOf = (change: Partial<RiftState>): number => at(change)!.shards;
  /** The door to a normal fight and the one to an elite. */
  const [normal, elite] = [map.doors[1]!.indexOf('fight'), map.doors[1]!.indexOf('elite')];
  const special = { room: 2, path: [0, normal, 0], shards: 4 };
  const boonsOf = (...families: readonly FamilyId[]): RiftState['build'] => ({
    boons: families.map((family) => ({ id: `${family}-passive`, rank: 1 })),
    items: ['leftovers'],
  });

  it('tells which special room it is', () => {
    expect(fits({ ...special, phase: near as 'shop' })).toBe(true);
    expect(fits({ ...special, phase: absent as 'shop' })).toBe(false);
    expect(fits({ ...special, phase: 'fork' })).toBe(true);
    expect(fits({ ...special, phase: 'offer' })).toBe(near === 'riddle');
  });

  it('leaves alone what is right', () => {
    const right = {
      ...FRESH,
      ...special,
      phase: 'fork',
      build: boonsOf(map.families[0]!),
    } as const;
    expect(fitToSeed(right, SEED)).toBe(right);
  });

  it('tells how many shards the rooms gave', () => {
    expect(shardsOf({ shards: 2 })).toBe(0);
    expect(shardsOf({ phase: 'offer', shards: 0 })).toBe(2);
    expect(shardsOf({ phase: 'offer', room: 1, path: [0, elite] })).toBe(6);
    expect(shardsOf({ ...special, shards: 99, phase: 'fork' })).toBe(4);
    // Left before or after the room was done: what the save says, or what is nearer to it.
    for (const shards of [0, 2]) expect(shardsOf({ phase: 'end', shards })).toBe(shards);
    expect(shardsOf({ phase: 'end', shards: 4 })).toBe(2);
    const inElite = { phase: 'end', room: 1, path: [0, elite] } as const;
    expect([0, 3, 5].map((shards) => shardsOf({ ...inElite, shards }))).toEqual([2, 2, 6]);
    const won = { phase: 'end', room: 14, path: Array<number>(15).fill(0), won: true } as const;
    expect(shardsOf({ ...won, shards: 0 })).toBe(shardsOf({ ...won, shards: 999 }));
  });

  it.each([undefined, null, '6', 5, 1e9])('repairs shards %s behind an elite door', (shards) => {
    const s = { ...FRESH, phase: 'offer', room: 1, path: [0, elite], shards: 6, rev: 4 } as const;
    expect(fitToSeed(load({ shards }, s)!, SEED)).toEqual(s);
  });

  it('drops boons that this run does not have, and the HP they gave', () => {
    for (const family of FAMILIES) {
      const { boons } = at({ build: boonsOf(family) })!.build;
      expect(boons.length, family).toBe(map.families.includes(family) ? 1 : 0);
    }
    // Among six families this one is missing somewhere, and its passive boon raises the maximum.
    const seed = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].find(
      (one) => !buildMap(one).families.includes('grass'),
    )!;
    const [kept] = buildMap(seed).families;
    const build = boonsOf('grass', kept!);
    const hp = maxHpOf({ ...FRESH, build });
    const s = fitToSeed({ ...FRESH, build, hp }, seed)!;
    expect(s.build).toEqual(boonsOf(kept!));
    expect(s.hp).toBe(maxHpOf(s));
    expect(s.hp).toBeLessThan(hp);
  });
});
