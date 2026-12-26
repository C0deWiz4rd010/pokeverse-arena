import { fixtureHero } from '../../../testing/rift-replay';
import { heroFromKit, kitOf, riftStats, toRiftMove } from './kit';
import type { RawMove } from './types';

const raw = (over: Partial<RawMove> = {}): RawMove => ({
  slug: 'test',
  type: 'fire',
  special: true,
  power: 40,
  accuracy: 100,
  priority: 0,
  hits100: 100,
  drain: 0,
  chance: 0,
  ...over,
});
const cooldowns = (slot: 0 | 1, powers: readonly number[], over: Partial<RawMove> = {}) =>
  powers.map((power) => toRiftMove(raw({ ...over, power }), 'cone', slot).cooldown);

describe('toRiftMove', () => {
  it('keeps name, type, category and shape', () => {
    expect(toRiftMove(raw(), 'lane', 0)).toEqual({
      slug: 'test',
      type: 'fire',
      special: true,
      power: 40,
      shape: 'lane',
      cooldown: 30,
      windup: 4,
      homing: false,
      drain: 0,
      recoil: 0,
    });
  });

  it('makes attack 1 quick', () => {
    expect(cooldowns(0, [20, 35, 40, 50, 55, 60, 85, 200])).toEqual([
      24, 28, 30, 34, 36, 38, 48, 48,
    ]);
  });

  it('makes the others slower the stronger they are', () => {
    expect(cooldowns(1, [0, 40, 50, 65, 90, 120, 150, 250])).toEqual([
      120, 120, 120, 165, 240, 330, 420, 420,
    ]);
  });

  it('takes a fifth off for priority, also at the lower limit, but not for attack 1', () => {
    expect(cooldowns(1, [40, 70, 80, 200], { priority: 1 })).toEqual([96, 144, 168, 336]);
    expect(cooldowns(1, [40], { priority: 2 })).toEqual([96]);
    expect(cooldowns(1, [40], { priority: -4 })).toEqual([120]);
    expect(cooldowns(0, [40], { priority: 1 })).toEqual([30]);
  });

  it('turns accuracy into a wind-up', () => {
    const windups = [100, 95, 90, 85, 75, 70, 50].map(
      (accuracy) => toRiftMove(raw({ accuracy }), 'shot', 1).windup,
    );
    expect(windups).toEqual([4, 5, 6, 7, 10, 11, 16]);
  });

  it('follows its target when it never misses in the games', () => {
    expect(toRiftMove(raw({ accuracy: 0 }), 'shot', 1)).toMatchObject({ homing: true, windup: 4 });
    expect(toRiftMove(raw({ accuracy: 50 }), 'shot', 1).homing).toBe(false);
  });

  it('counts all hits together, also for the cooldown', () => {
    expect(toRiftMove(raw({ power: 25, hits100: 310 }), 'blast', 1)).toMatchObject({
      power: 77,
      cooldown: 201,
    });
    expect(toRiftMove(raw({ power: 25, hits100: 200 }), 'shot', 0)).toMatchObject({
      power: 50,
      cooldown: 34,
    });
  });

  it('separates drain and recoil', () => {
    expect(toRiftMove(raw({ drain: 75 }), 'shot', 1)).toMatchObject({ drain: 75, recoil: 0 });
    const recoil = toRiftMove(raw({ drain: -33 }), 'dash', 1);
    expect([recoil.drain, recoil.recoil]).toEqual([0, 33]);
  });

  it('joins the status problem and its chance', () => {
    const burning = toRiftMove(raw({ ailment: 'burn', chance: 10 }), 'cone', 0);
    expect(burning.ailment).toEqual({ id: 'burn', chance: 10 });
    expect(toRiftMove(raw(), 'cone', 0)).not.toHaveProperty('ailment');
  });
});

describe('riftStats', () => {
  const base = (...v: readonly [number, number, number, number, number, number]) => ({
    hp: v[0],
    attack: v[1],
    defense: v[2],
    'special-attack': v[3],
    'special-defense': v[4],
    speed: v[5],
  });

  it('brings everybody to the same total', () => {
    const middle = riftStats(base(80, 80, 80, 80, 80, 80));
    expect(middle).toEqual({
      hp: 155,
      attack: 100,
      defense: 100,
      'special-attack': 100,
      'special-defense': 100,
      speed: 100,
    });
    expect(riftStats(base(40, 40, 40, 40, 40, 40))).toEqual(middle);
    expect(riftStats(base(113, 113, 113, 113, 113, 113))).toEqual(middle);
  });

  it('keeps every stat between 50 and 120 before the level counts', () => {
    expect(riftStats(base(300, 10, 10, 10, 10, 140))).toEqual({
      hp: 195,
      attack: 70,
      defense: 70,
      'special-attack': 70,
      'special-defense': 70,
      speed: 140,
    });
    expect(riftStats(base(10, 100, 100, 100, 100, 100)).hp).toBe(125);
  });

  it('rounds to the nearest whole number', () => {
    // Pikachu, total 320: × 1.5 gives 52.5, 82.5, 60, 75, 75 and 135.
    expect(riftStats(base(35, 55, 40, 50, 50, 90))).toEqual({
      hp: 128,
      attack: 103,
      defense: 80,
      'special-attack': 95,
      'special-defense': 95,
      speed: 140,
    });
  });
});

describe('kitOf', () => {
  it('builds Pikachu', () => {
    const kit = kitOf(25)!;
    expect(kit).toMatchObject({ species: 25, types: ['electric'], stats: { hp: 128, speed: 140 } });
    expect(kit.moves.map((m) => [m.slug, m.shape, m.power, m.cooldown, m.windup])).toEqual([
      ['electroweb', 'fan', 55, 36, 5],
      ['brick-break', 'cone', 75, 195, 4],
      ['thunderbolt', 'lane', 90, 240, 4],
      ['play-rough', 'blast', 90, 240, 6],
    ]);
  });

  it('knows only the playable Pokémon', () => {
    // Caterpie is a foe, Snorlax a boss, Ivysaur in nobody's list.
    for (const species of [10, 143, 2, 0, -1, 1.5, Number.NaN]) expect(kitOf(species)).toBeNull();
  });
});

describe('heroFromKit', () => {
  it('adds the state of the run and changes nothing else', () => {
    const kit = kitOf(25)!;
    const { mods } = fixtureHero();
    const hero = heroFromKit(kit, mods, 77, true);
    expect(hero).toEqual({ ...kit, mods, hp: 77, revived: true });
  });
});
