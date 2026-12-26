import { emptyRoom, fixtureHero } from '../../../testing/rift-replay';
import { computeDamage, damageRange } from '../engine/damage';
import { typeCode } from './codes';
import {
  CRIT_ONE_IN,
  damageToFoe,
  damageToHero,
  foeSheet,
  rollCrit,
  shareOf,
  typeEffect,
} from './damage';
import type { HeroSpec, RiftMove, RoomSpec } from './types';
import { KIND, addFoe, createWorld } from './world';

const NEUTRAL = 9999;
const move = (over: Partial<RiftMove>): RiftMove => ({
  ...fixtureHero().moves[0]!,
  power: 40,
  ...over,
});
const world = (hero: Partial<HeroSpec> = {}, zone: RoomSpec['zone'] = 0) =>
  createWorld({ ...emptyRoom(15, 15), zone }, fixtureHero(hero), 'damage');

/** Everything `roll` gives in many tries, from low to high. */
const outcomes = (roll: () => number) =>
  [...new Set(Array.from({ length: 600 }, roll))].sort((a, b) => a - b);

describe('the type effect', () => {
  it.each([
    ['foe', 'electric', ['water', 'flying'], 2],
    ['foe', 'electric', ['ground'], 0.25],
    ['foe', 'fire', ['water'], 0.5],
    ['boss', 'water', ['steel', 'ground'], 1.5],
    ['boss', 'electric', ['steel', 'ground'], 0.8],
    ['boss', 'normal', ['normal'], 1],
    ['hero', 'ground', ['electric'], 1.5],
    ['hero', 'normal', ['ghost'], 0.5],
    ['hero', 'normal', [], 1],
  ] as const)('on a %s, %s against %j is %d', (target, type, types, effect) => {
    expect(typeEffect(type, types, target)).toBe(effect);
  });
});

describe('damage to a foe', () => {
  it('is what the battle engine rolls, with and without a critical hit', () => {
    const w = world({ types: ['fire'], moves: [move({ type: 'fire' })] });
    const i = addFoe(w, KIND.swarmer, NEUTRAL, 3000, 3000, 60);
    const usual = { level: 50, power: 40, attack: 100, defense: 100, stab: 1.5 };
    for (const crit of [false, true]) {
      const range = damageRange({ ...usual, typeEffectiveness: 1, crit });
      expect(outcomes(() => damageToFoe(w, i, 0, crit))).toEqual([...new Set(range)]);
    }
  });

  it.each([
    [40, 26],
    [90, 56],
  ])('with power %i and average stats is about %i', (power, about) => {
    const w = world({ moves: [move({ power })] });
    const i = addFoe(w, KIND.swarmer, NEUTRAL, 3000, 3000, 60);
    let sum = 0;
    for (let n = 0; n < 1000; n++) sum += damageToFoe(w, i, 0, false);
    expect(Math.abs(sum / 1000 - about)).toBeLessThan(1);
  });

  it('uses the right stats and types, for a boss its limits and the mean of its defences', () => {
    const hero = {
      types: ['electric'] as const,
      stats: { ...fixtureHero().stats, attack: 70, 'special-attack': 140 },
      moves: [move({ type: 'electric', special: true }), move({ type: 'rock' })],
    };
    const w = world(hero);
    // Steelix: weak against special attacks, immune to Electric, resists Rock.
    const boss = addFoe(w, KIND.steelix, 208, 5000, 5000, 5400);
    const { stats } = foeSheet(208);
    const defense = Math.floor((stats.defense + stats['special-defense']) / 2);
    expect(stats.defense).toBeGreaterThan(stats['special-defense']);
    const expected = (attack: number, stab: number) =>
      damageRange({
        level: 50,
        power: 40,
        attack,
        defense,
        stab,
        typeEffectiveness: 0.8,
        crit: false,
      });
    expect(outcomes(() => damageToFoe(w, boss, 0, false))).toEqual([
      ...new Set(expected(140, 1.5)),
    ]);
    expect(outcomes(() => damageToFoe(w, boss, 1, false))).toEqual([...new Set(expected(70, 1))]);
    // Any other foe keeps its two defences.
    const foe = addFoe(w, KIND.guard, 208, 9000, 5000, 5400);
    const ratio = damageToFoe(w, foe, 0, false) / damageToFoe(w, foe, 1, false);
    expect(ratio).toBeGreaterThan(3);
  });

  it('keeps apart who is asked for', () => {
    const w = world({ moves: [move({ power: 40 }), move({ power: 100 })] });
    const other = world({ moves: [move({ power: 200 })] });
    addFoe(w, KIND.swarmer, NEUTRAL, 3000, 3000, 60);
    addFoe(w, KIND.swarmer, 74, 4000, 3000, 60);
    addFoe(other, KIND.swarmer, NEUTRAL, 3000, 3000, 60);
    const most = (roll: () => number) => outcomes(roll).at(-1);
    const seen = [
      most(() => damageToFoe(w, 0, 0, false)),
      most(() => damageToFoe(w, 0, 1, false)),
      most(() => damageToFoe(w, 1, 0, false)),
      most(() => damageToFoe(other, 0, 0, false)),
    ];
    expect(new Set(seen).size).toBe(4);
  });
});

describe('damage to you', () => {
  it.each([
    [0, 0.6],
    [1, 0.72],
    [2, 1.75],
  ] as const)('has no bonus for the own type and the modifier of zone %i', (zone, modifier) => {
    const w = world({}, zone);
    const all = Array.from({ length: 16 }, (_, n) =>
      computeDamage({
        level: 50,
        power: 60,
        attack: 100,
        defense: 100,
        stab: 1,
        typeEffectiveness: 1,
        crit: false,
        roll: (85 + n) / 100,
        modifier,
      }),
    );
    const seen = outcomes(() => damageToHero(w, NEUTRAL, typeCode('fire'), 60, false));
    expect(seen).toEqual([...new Set(all.map((result) => result.damage))]);
    if (zone === 0) expect(seen).toContain(15);
  });

  it('comes from the better side of the foe and counts your types up to 1.5', () => {
    const stats = { ...fixtureHero().stats, defense: 70, 'special-defense': 140 };
    const w = world({ stats, types: ['water', 'flying'] });
    const most = (species: number, type: 'electric' | 'normal') =>
      outcomes(() => damageToHero(w, species, typeCode(type), 60, false)).at(-1)!;
    // Geodude attacks with its fists, Oddish with its powders.
    expect(foeSheet(74).special).toBe(false);
    expect(foeSheet(1).special).toBe(true);
    expect(most(74, 'normal')).toBeGreaterThan(most(1, 'normal') * 1.5);
    const ratio = most(74, 'electric') / most(74, 'normal');
    expect(ratio).toBeGreaterThan(1.4);
    expect(ratio).toBeLessThan(1.6);
  });
});

describe('damage of a boss to you', () => {
  const most = (types: HeroSpec['types'], species: number, type: RiftMove['type']) =>
    outcomes(() => damageToHero(world({ types }), species, typeCode(type), 90, false)).at(-1)!;

  it('is at least 0.8 and at most 1.5 times the usual, whatever you are', () => {
    // Steelix, Ground: not on Flying in the games, four times on Fire and Rock.
    const usual = most(['normal'], 208, 'ground');
    expect(most(['flying'], 208, 'ground') / usual).toBeCloseTo(0.8, 1);
    expect(most(['fire', 'rock'], 208, 'ground') / usual).toBeCloseTo(1.5, 1);
    // Geodude is no boss.
    const less = most(['flying'], 74, 'ground') / most(['normal'], 74, 'ground');
    expect(less).toBeCloseTo(0.5, 1);
  });

  it('counts the defence it goes against, not the mean of both', () => {
    const stats = { ...fixtureHero().stats, defense: 70, 'special-defense': 140 };
    const of = (species: number) =>
      outcomes(() => damageToHero(world({ stats }), species, typeCode('normal'), 90, false)).at(-1);
    const mirrored = { ...stats, defense: 140, 'special-defense': 70 };
    const other = outcomes(() =>
      damageToHero(world({ stats: mirrored }), 143, typeCode('normal'), 90, false),
    ).at(-1)!;
    expect(foeSheet(143).special).toBe(false);
    expect(of(143)! / other).toBeGreaterThan(1.8);
  });
});

describe('luck and rounding', () => {
  it('makes one hit in 24 critical, more with a bonus', () => {
    const w = world();
    const share = (pct: number) => {
      let crits = 0;
      for (let n = 0; n < 48_000; n++) if (rollCrit(w, pct)) crits++;
      return crits / 48_000;
    };
    expect(CRIT_ONE_IN).toBe(24);
    expect(share(100)).toBeCloseTo(1 / 24, 2);
    expect(share(200)).toBeCloseTo(1 / 12, 2);
    expect(share(0)).toBe(0);
  });

  it.each([
    [26, 1000, 26],
    [26, 1150, 30],
    [26, 400, 10],
    [10, 250, 3],
    [1, 250, 1],
  ])('of %i damage %i thousandths are %i', (damage, share, result) => {
    expect(shareOf(damage, share)).toBe(result);
  });
});

describe('what is known of a foe', () => {
  it('knows types and what they are immune to', () => {
    // Sheets: Geodude, Bronzor (Steel), Joltik (Bug, Electric).
    expect(foeSheet(74)).toMatchObject({ noBurn: false, noPoison: false, noFreeze: false });
    expect(foeSheet(436)).toMatchObject({ noPoison: true, noBurn: false });
    expect(foeSheet(595)).toMatchObject({ noParalysis: true, noPoison: false });
    expect(foeSheet(228)).toMatchObject({ noBurn: true, noFreeze: false });
  });

  it('takes an unknown species as average without a type', () => {
    expect(foeSheet(NEUTRAL).types).toEqual([]);
    expect(foeSheet(NEUTRAL).stats).toMatchObject({ attack: 100, defense: 100, speed: 100 });
    expect(foeSheet(NEUTRAL)).toBe(foeSheet(NEUTRAL));
  });
});
