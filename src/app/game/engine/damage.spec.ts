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
  stabFor,
  stabForSide,
} from './damage';
import { freshField, freshVolatiles } from './battle-types';
import type { Battler, BattleMove, BattleSide } from './battle-types';
import { freshStages } from './stat-stages';

const tackle: BattleMove = {
  name: 'Tackle',
  type: 'normal',
  power: 40,
  accuracy: 100,
  damageClass: 'physical',
};
const ember: BattleMove = {
  name: 'Ember',
  type: 'fire',
  power: 40,
  accuracy: 100,
  damageClass: 'special',
};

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
