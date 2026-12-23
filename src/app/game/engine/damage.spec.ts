import { describe, expect, it } from 'vitest';
import {
  DAMAGE_ROLLS,
  basePowerOf,
  computeDamage,
  computeMoveDamage,
  damageRange,
  expectedHits,
  moveDamageRange,
  moveEffectiveness,
  pokeRound,
  sheerForceApplies,
  sideSpeed,
  stabFor,
  stabForSide,
} from './damage';
import { freshField, freshVolatiles } from './battle-types';
import type { Battler, BattleMove, BattleSide, Field } from './battle-types';
import { freshStages } from './stat-stages';
import { makeEmber, makeMove } from '../../../testing/battle';

const tackle = makeMove();
const ember = makeEmber();

function battler(overrides: Partial<Battler> = {}): Battler {
  return {
    id: 1,
    name: 'Test',
    level: 50,
    types: ['normal'],
    stats: {
      hp: 150,
      attack: 100,
      defense: 100,
      'special-attack': 100,
      'special-defense': 100,
      speed: 100,
    },
    moves: [tackle],
    ...overrides,
  };
}

describe('computeDamage', () => {
  it('returns 0 for status moves (power 0)', () => {
    const r = computeDamage({
      level: 50,
      power: 0,
      attack: 100,
      defense: 100,
      stab: 1,
      typeEffectiveness: 1,
      crit: false,
      roll: 1,
    });
    expect(r.damage).toBe(0);
  });

  it('returns 0 against immune types regardless of power', () => {
    const r = computeDamage({
      level: 50,
      power: 120,
      attack: 200,
      defense: 50,
      stab: 1.5,
      typeEffectiveness: 0,
      crit: true,
      roll: 1,
    });
    expect(r.damage).toBe(0);
  });

  it('deals at least 1 damage on a connecting hit', () => {
    const r = computeDamage({
      level: 1,
      power: 1,
      attack: 1,
      defense: 255,
      stab: 1,
      typeEffectiveness: 0.25,
      crit: false,
      roll: 0.85,
    });
    expect(r.damage).toBeGreaterThanOrEqual(1);
  });

  it('scales up with crit, STAB and super-effectiveness', () => {
    const base = computeDamage({
      level: 50,
      power: 80,
      attack: 120,
      defense: 80,
      stab: 1,
      typeEffectiveness: 1,
      crit: false,
      roll: 1,
    }).damage;
    const boosted = computeDamage({
      level: 50,
      power: 80,
      attack: 120,
      defense: 80,
      stab: 1.5,
      typeEffectiveness: 2,
      crit: true,
      roll: 1,
    }).damage;
    expect(boosted).toBeGreaterThan(base * 3); // 1.5 * 2 * 1.5 = 4.5x
  });

  it('min roll is lower than max roll', () => {
    const common = {
      level: 50,
      power: 80,
      attack: 120,
      defense: 80,
      stab: 1,
      typeEffectiveness: 1,
      crit: false,
    };
    const min = computeDamage({ ...common, roll: 0.85 }).damage;
    const max = computeDamage({ ...common, roll: 1 }).damage;
    expect(min).toBeLessThan(max);
  });
});

describe('damage helpers', () => {
  it('applies STAB only when the move shares the attacker type', () => {
    expect(stabFor(battler({ types: ['fire'] }), ember)).toBe(1.5);
    expect(stabFor(battler({ types: ['water'] }), ember)).toBe(1);
  });

  it('reads type effectiveness from the chart', () => {
    expect(moveEffectiveness(ember, ['grass'])).toBe(2);
    expect(moveEffectiveness(ember, ['water'])).toBe(0.5);
  });

  it('computeMoveDamage uses special stats for special moves', () => {
    const attacker = side(
      battler({
        types: ['fire'],
        stats: { ...battler().stats, attack: 10, 'special-attack': 200 },
      }),
    );
    const defender = side(battler({ types: ['grass'] }));
    const r = computeMoveDamage({
      attacker,
      defender,
      field: freshField(),
      move: ember,
      crit: false,
      roll: 1,
    });
    expect(r.effectiveness).toBe(2);
    expect(r.stab).toBe(1.5);
    expect(r.damage).toBeGreaterThan(0);
  });

  it('burn halves physical damage only', () => {
    const base = { defender: side(battler()), field: freshField(), crit: false, roll: 1 };
    const healthy = side(battler());
    const burned = side(battler(), { status: 'burn' });
    const phys = computeMoveDamage({ ...base, attacker: healthy, move: tackle }).damage;
    expect(computeMoveDamage({ ...base, attacker: burned, move: tackle }).damage).toBeLessThan(
      phys * 0.6,
    );
    const spec = { ...ember, type: 'normal' as const };
    expect(computeMoveDamage({ ...base, attacker: burned, move: spec }).damage).toBe(
      computeMoveDamage({ ...base, attacker: healthy, move: spec }).damage,
    );
  });
});

function side(b: Battler, o: Partial<BattleSide> = {}): BattleSide {
  return {
    battler: b,
    currentHp: b.stats.hp,
    maxHp: b.stats.hp,
    pp: [],
    status: 'none',
    sleepTurns: 0,
    toxicCounter: 0,
    stages: freshStages(),
    volatiles: freshVolatiles(),
    itemUsed: false,
    ...o,
  };
}

describe('Gen 5+ damage rounding and the 16 rolls', () => {
  const common = {
    level: 50,
    power: 80,
    attack: 120,
    defense: 100,
    stab: 1.5,
    typeEffectiveness: 2,
    crit: false,
  };

  it('exposes the 16 discrete rolls from 85 % to 100 %', () => {
    expect(DAMAGE_ROLLS).toHaveLength(16);
    expect(DAMAGE_ROLLS[0]).toBe(0.85);
    expect(DAMAGE_ROLLS[15]).toBe(1);
  });

  it('rounds half down (pokeRound)', () => {
    expect(pokeRound(10.5)).toBe(10);
    expect(pokeRound(10.51)).toBe(11);
    expect(pokeRound(10.49)).toBe(10);
  });

  it('floors after the roll, pokeRounds STAB and floors after the type multiplier', () => {
    // base = floor(floor(22 * 80 * 120 / 100) / 50) + 2 = floor(2112 / 50) + 2 = 44
    // roll 85: floor(44 * 85 / 100) = 37; STAB: pokeRound(55.5) = 55; ×2 = 110
    expect(computeDamage({ ...common, roll: 0.85 }).damage).toBe(110);
    // roll 100: 44; STAB 66; ×2 = 132 — the max roll is reachable
    expect(computeDamage({ ...common, roll: 1 }).damage).toBe(132);
  });

  it('applies the crit before the roll and the weather before the crit', () => {
    // 44 → crit floor(66) → roll 100 → 66 → STAB 99 → ×2 = 198
    expect(computeDamage({ ...common, crit: true, roll: 1 }).damage).toBe(198);
    // 44 → sun pokeRound(66) → 66 → STAB 99 → ×2 = 198
    expect(computeDamage({ ...common, weather: 1.5, roll: 1 }).damage).toBe(198);
  });

  it('snaps off-grid rolls to the nearest step', () => {
    expect(computeDamage({ ...common, roll: 0.8 }).damage).toBe(
      computeDamage({ ...common, roll: 0.85 }).damage,
    );
  });

  it('damageRange lists every outcome, lowest first', () => {
    const range = damageRange(common);
    expect(range).toHaveLength(16);
    expect(range[0]).toBe(110);
    expect(range[15]).toBe(132);
    expect([...range].sort((a, b) => a - b)).toEqual(range);
  });

  it('moveDamageRange runs the whole move pipeline for all 16 rolls', () => {
    const range = moveDamageRange({
      attacker: side(battler()),
      defender: side(battler()),
      field: freshField(),
      move: tackle,
      crit: false,
    });
    expect(range).toHaveLength(16);
    expect(range[0]!).toBeLessThan(range[15]!);
  });
});

describe('move power and STAB details', () => {
  it('Huge Power doubles Attack but not Sp. Atk', () => {
    const base = { defender: side(battler()), field: freshField(), crit: false, roll: 1 };
    const huge = side(battler({ ability: 'huge-power' }));
    const plain = side(battler());
    const special = { ...ember, type: 'normal' as const };
    expect(computeMoveDamage({ ...base, attacker: huge, move: special }).damage).toBe(
      computeMoveDamage({ ...base, attacker: plain, move: special }).damage,
    );
    expect(computeMoveDamage({ ...base, attacker: huge, move: tackle }).damage).toBeGreaterThan(
      computeMoveDamage({ ...base, attacker: plain, move: tackle }).damage * 1.8,
    );
  });

  it('Tera STAB: 2× on a matching type, 2.25× with Adaptability, 1.5× on a new type', () => {
    const fire = (o: Partial<BattleSide> = {}, ability?: Battler['ability']) =>
      side(battler({ types: ['fire'], ability }), o);
    expect(stabForSide(fire({ terastallized: 'fire' }), ember)).toBe(2);
    expect(stabForSide(fire({ terastallized: 'fire' }, 'adaptability'), ember)).toBe(2.25);
    expect(stabForSide(fire({}, 'adaptability'), ember)).toBe(2);
    const water = { ...ember, type: 'water' as const };
    expect(stabForSide(fire({ terastallized: 'water' }), water)).toBe(1.5);
    expect(stabForSide(fire({ terastallized: 'water' }, 'adaptability'), water)).toBe(2);
    expect(stabForSide(fire({ terastallized: 'water' }), ember)).toBe(1.5); // original STAB stays
    // Adaptability belongs to the current type only: the original one keeps the plain 1.5.
    expect(stabForSide(fire({ terastallized: 'water' }, 'adaptability'), ember)).toBe(1.5);
  });

  it('Tera raises weak Tera-type moves to 60 power, but not priority or multi-hit moves', () => {
    const base = { defender: side(battler()), field: freshField(), crit: false, roll: 1 };
    const tera = side(battler({ types: ['normal'] }), { terastallized: 'normal' });
    const weak = { ...tackle, power: 20 };
    const sixty = { ...tackle, power: 60 };
    expect(computeMoveDamage({ ...base, attacker: tera, move: weak }).damage).toBe(
      computeMoveDamage({ ...base, attacker: tera, move: sixty }).damage,
    );
    const quick = { ...weak, priority: 1 };
    expect(computeMoveDamage({ ...base, attacker: tera, move: quick }).damage).toBeLessThan(
      computeMoveDamage({ ...base, attacker: tera, move: sixty }).damage,
    );
    const multi = { ...weak, multiHit: [2, 5] as const };
    expect(computeMoveDamage({ ...base, attacker: tera, move: multi }).damage).toBeLessThan(
      computeMoveDamage({ ...base, attacker: tera, move: sixty }).damage,
    );
  });

  it('typeless moves ignore type matchups and STAB', () => {
    const struggle = { ...tackle, typeless: true };
    expect(moveEffectiveness(struggle, ['ghost'])).toBe(1);
    expect(stabFor(battler({ types: ['normal'] }), struggle)).toBe(1);
  });

  it('Sheer Force only counts real secondary effects', () => {
    expect(sheerForceApplies({ ...tackle, secondary: { chance: 10, flinch: true } })).toBe(true);
    expect(
      sheerForceApplies({ ...tackle, selfEffect: { chance: 100, boosts: { speed: 1 } } }),
    ).toBe(true);
    expect(
      sheerForceApplies({ ...tackle, selfEffect: { chance: 100, boosts: { defense: -1 } } }),
    ).toBe(false);
    expect(sheerForceApplies(tackle)).toBe(false);
  });

  it('averages multi-hit strikes', () => {
    expect(expectedHits(tackle)).toBe(1);
    expect(expectedHits({ ...tackle, multiHit: [2, 5] })).toBe(3.1);
    expect(expectedHits({ ...tackle, multiHit: [2, 2] })).toBe(2);
    expect(expectedHits({ ...tackle, multiHit: [1, 3] })).toBe(2);
  });

  it('resolves weight-, Speed- and HP-based power', () => {
    const light = side(battler({ weight: 8 }));
    const heavy = side(battler({ weight: 300 }));
    const unknown = side(battler());
    const kick = { ...tackle, power: 60, powerFn: 'target-weight' as const };
    expect(basePowerOf(kick, light, light)).toBe(20);
    expect(basePowerOf(kick, light, heavy)).toBe(120);
    expect(basePowerOf(kick, light, side(battler({ weight: 60 })))).toBe(80);
    expect(basePowerOf(kick, light, unknown)).toBe(60);
    const slam = { ...tackle, power: 60, powerFn: 'weight-ratio' as const };
    expect(basePowerOf(slam, heavy, light)).toBe(120);
    expect(basePowerOf(slam, light, heavy)).toBe(40);
    expect(basePowerOf(slam, unknown, heavy)).toBe(60);
    const fast = side(battler({ stats: { ...battler().stats, speed: 400 } }));
    const slow = side(battler({ stats: { ...battler().stats, speed: 50 } }));
    expect(basePowerOf({ ...tackle, powerFn: 'gyro-ball' }, slow, fast)).toBe(150);
    expect(basePowerOf({ ...tackle, powerFn: 'gyro-ball' }, fast, slow)).toBe(4);
    expect(basePowerOf({ ...tackle, powerFn: 'electro-ball' }, fast, slow)).toBe(150);
    expect(basePowerOf({ ...tackle, powerFn: 'electro-ball' }, slow, fast)).toBe(40);
    const hurt = side(battler(), { currentHp: 3 });
    expect(basePowerOf({ ...tackle, powerFn: 'low-hp' }, hurt, unknown)).toBe(200);
    expect(basePowerOf({ ...tackle, powerFn: 'low-hp' }, unknown, unknown)).toBe(20);
    expect(basePowerOf({ ...tackle, powerFn: 'high-hp' }, unknown, unknown)).toBe(150);
    expect(
      basePowerOf({ ...tackle, powerFn: 'high-hp' }, side(battler(), { currentHp: 75 }), unknown),
    ).toBe(75);
  });
});

/**
 * Level 50, every stat 100, no crit, highest roll. By hand, with power P and Attack A:
 * floor(floor(22 * P * A / 100) / 50) + 2, then STAB (half rounds down), then the item factor.
 */
describe('damage rules of the current games', () => {
  const top = (attacker: BattleSide, move: BattleMove, defender = side(battler())): number =>
    computeMoveDamage({ attacker, defender, field: freshField(), move, crit: false, roll: 1 })
      .damage;
  const physical = makeMove({ power: 80 });
  const special = makeMove({ power: 80, damageClass: 'special' });

  describe('Guts', () => {
    const guts = (status: BattleSide['status']) => side(battler({ ability: 'guts' }), { status });

    it('boosts Attack, not Sp. Atk', () => {
      expect(top(guts('none'), physical)).toBe(55); // 35 + 2 = 37, x1.5
      expect(top(guts('none'), special)).toBe(55);
      expect(top(guts('burn'), physical)).toBe(81); // Attack 150: 52 + 2 = 54, x1.5
      expect(top(guts('burn'), special)).toBe(55);
    });

    it.each(['paralysis', 'poison', 'toxic', 'sleep', 'freeze'] as const)(
      'works the same with %s',
      (status) => {
        expect(top(guts(status), physical)).toBe(81);
        expect(top(guts(status), special)).toBe(55);
      },
    );
  });

  describe('power from Speed', () => {
    const gyro = makeMove({ powerFn: 'gyro-ball' });
    const electro = makeMove({ powerFn: 'electro-ball' });
    const paralysed = side(battler(), { status: 'paralysis' });
    const scarf = side(battler({ item: 'choice-scarf' }));
    const plain = side(battler());
    const field = (over: Partial<Field> = {}): Field => ({ ...freshField(), ...over });

    // Gyro Ball: floor(25 * target / user) + 1. Electro Ball: 40, 60, 80, 120, 150 from a
    // user / target ratio of 0, 1, 2, 3, 4.
    it.each<[string, BattleSide, BattleSide, Field, number, number]>([
      ['equal Speed', plain, plain, field(), 26, 60],
      ['a paralysed user', paralysed, plain, field(), 51, 40],
      ['a paralysed target', plain, paralysed, field(), 13, 80],
      ['a target with Choice Scarf', plain, scarf, field(), 38, 40],
      ['Tailwind for the target', plain, plain, field({ tailwind: [0, 3] }), 51, 40],
      ['Tailwind for the user', plain, plain, field({ tailwind: [3, 0] }), 13, 80],
      ['Choice Scarf and Tailwind', scarf, plain, field({ tailwind: [3, 0] }), 9, 120],
      [
        'a Swift Swim target in rain',
        plain,
        side(battler({ ability: 'swift-swim' })),
        field({ weather: 'rain' }),
        51,
        40,
      ],
      ['Trick Room (no effect)', plain, plain, field({ trickRoom: 3 }), 26, 60],
      [
        'a user whose halved Speed rounds down to 50',
        side(battler({ stats: { ...battler().stats, speed: 101 } }), { status: 'paralysis' }),
        plain,
        field(),
        51,
        40,
      ],
    ])('counts %s', (_, user, target, on, gyroPower, electroPower) => {
      expect(basePowerOf(gyro, user, target, on, 0)).toBe(gyroPower);
      expect(basePowerOf(electro, user, target, on, 0)).toBe(electroPower);
    });

    it('knows whose Tailwind it is when side 1 attacks', () => {
      const wind = field({ tailwind: [3, 0] });
      expect(basePowerOf(gyro, plain, plain, wind, 1)).toBe(51);
      expect(basePowerOf(electro, plain, plain, wind, 1)).toBe(40);
    });
  });

  it('rounds Speed down at every step', () => {
    const speed = (value: number, over: Partial<BattleSide> = {}, item?: Battler['item']) =>
      sideSpeed(side(battler({ item, stats: { ...battler().stats, speed: value } }), over));
    expect(speed(61, {}, 'choice-scarf')).toBe(91); // 91.5
    expect(speed(101, { status: 'paralysis' })).toBe(50); // 50.5
    expect(speed(101, { stages: { ...freshStages(), speed: 1 } })).toBe(151); // 151.5
    // 101 -> 151 -> 226.5 -> 226 -> 113
    const all = { status: 'paralysis', stages: { ...freshStages(), speed: 1 } } as const;
    expect(speed(101, all, 'choice-scarf')).toBe(113);
  });

  describe('the 60-power floor after Terastallizing', () => {
    // Tera Normal on a Normal type: STAB x2, so 60 power is (26 + 2) * 2 = 56.
    const tera = (over: Partial<Battler> = {}, live: Partial<BattleSide> = {}) =>
      side(battler(over), { terastallized: 'normal', ...live });

    it('leaves variable-power moves alone', () => {
      const light = side(battler({ weight: 8 }));
      const formula = (powerFn: BattleMove['powerFn']) => makeMove({ power: 60, powerFn });
      expect(top(tera(), formula('target-weight'), light)).toBe(20); // power 20: (8 + 2) * 2
      expect(top(tera(), formula('low-hp'))).toBe(20);
      expect(top(tera({}, { currentHp: 15 }), formula('high-hp'))).toBe(16); // power 15
      expect(top(tera(), makeMove({ power: 20 }))).toBe(56);
    });

    it('is checked after the power boosts', () => {
      const flinch = { secondary: { chance: 10, flinch: true } };
      const technician = tera({ ability: 'technician' });
      expect(top(technician, makeMove({ power: 30 }))).toBe(56); // 45
      expect(top(technician, makeMove({ power: 40 }))).toBe(56); // exactly 60
      expect(top(technician, makeMove({ power: 50 }))).toBe(70); // 75: (33 + 2) * 2
      expect(top(tera({ ability: 'sheer-force' }), makeMove({ power: 40, ...flinch }))).toBe(56);
      expect(
        top(tera({ ability: 'tough-claws' }), makeMove({ power: 40, flags: { contact: true } })),
      ).toBe(56);
      expect(top(tera({ item: 'silk-scarf' }), makeMove({ power: 50 }))).toBe(56); // exactly 60
      expect(top(tera({ item: 'muscle-band' }), makeMove({ power: 40 }))).toBe(56);
    });

    it('lifts a move that Misty Terrain has halved', () => {
      const field: Field = { ...freshField(), terrain: 'misty' };
      const attacker = side(battler({ types: ['dragon'] }), { terastallized: 'dragon' });
      const move = makeMove({ type: 'dragon', power: 100 });
      const defender = side(battler());
      expect(
        computeMoveDamage({ attacker, defender, field, move, crit: false, roll: 1 }).damage,
      ).toBe(56);
    });

    it('does not swallow what is no power boost', () => {
      expect(top(tera({ item: 'life-orb' }), makeMove({ power: 40 }))).toBe(73); // 56 * 1.3
      expect(top(tera({ item: 'silk-scarf' }), makeMove({ power: 80 }))).toBe(89); // 74 * 1.2
      // Blaze comes on top: 60 * 1.5 = 90 power, (39 + 2) * 2
      const blaze = side(battler({ types: ['fire'], ability: 'blaze' }), {
        terastallized: 'fire',
        currentHp: 40,
      });
      expect(top(blaze, makeMove({ type: 'fire', power: 40 }))).toBe(82);
    });
  });

  it('Adaptability gives the old type no more than the usual bonus after Terastallizing', () => {
    const attacker = side(battler({ types: ['fire'], ability: 'adaptability' }), {
      terastallized: 'water',
    });
    expect(top(attacker, makeMove({ type: 'fire', power: 80 }))).toBe(55); // 37 * 1.5
    expect(top(attacker, makeMove({ type: 'water', power: 80 }))).toBe(74); // 37 * 2
  });
});
