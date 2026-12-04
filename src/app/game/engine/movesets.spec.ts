import { describe, expect, it } from 'vitest';
import type { BattleMove } from './battle-types';
import {
  damagingPickScore,
  pickMoveset,
  pickTeraType,
  utilityPickScore,
  type MovesetOwner,
} from './movesets';

const atk = (name: string, o: Partial<BattleMove> = {}): BattleMove => ({
  name,
  type: 'normal',
  power: 80,
  accuracy: 100,
  damageClass: 'physical',
  ...o,
});
const util = (name: string, o: Partial<BattleMove> = {}): BattleMove => ({
  name,
  type: 'normal',
  power: 0,
  accuracy: 0,
  damageClass: 'status',
  ...o,
});

const stats = (attack: number, special: number) => ({
  hp: 150,
  attack,
  defense: 100,
  'special-attack': special,
  'special-defense': 100,
  speed: 100,
});
const physical: MovesetOwner = { types: ['fire'], stats: stats(130, 70) };
const specialist: MovesetOwner = { types: ['fire'], stats: stats(70, 130) };

describe('damagingPickScore', () => {
  it('rewards STAB, accuracy and the right attacking stat', () => {
    const stab = atk('flare', { type: 'fire' });
    const neutral = atk('slam');
    expect(damagingPickScore(stab, physical)).toBeGreaterThan(damagingPickScore(neutral, physical));
    expect(damagingPickScore(atk('wild', { accuracy: 50 }), physical)).toBeLessThan(
      damagingPickScore(neutral, physical),
    );
    expect(damagingPickScore(neutral, specialist)).toBeLessThan(
      damagingPickScore({ ...neutral, damageClass: 'special' }, specialist),
    );
    expect(damagingPickScore(util('dance'), physical)).toBe(0);
  });

  it('pushes Explosion, recharge and charge moves down the list', () => {
    const plain = damagingPickScore(atk('slam', { power: 100 }), physical);
    expect(
      damagingPickScore(atk('explosion', { power: 250, selfKo: true }), physical),
    ).toBeLessThan(plain);
    expect(
      damagingPickScore(atk('hyper-beam', { power: 150, recharge: true }), physical),
    ).toBeLessThan(plain);
    expect(damagingPickScore(atk('sky-attack', { power: 140, charge: {} }), physical)).toBeLessThan(
      plain,
    );
  });

  it('values multi-hit moves by their average hits and flat-damage moves at ~65 power', () => {
    expect(
      damagingPickScore(atk('bullet-seed', { power: 25, multiHit: [2, 5] }), physical),
    ).toBeCloseTo(damagingPickScore(atk('x', { power: 77.5 }), physical), 0);
    expect(
      damagingPickScore(
        atk('seismic-toss', { power: 1, fixedDamage: 'level', type: 'fighting' }),
        physical,
      ),
    ).toBe(65);
  });
});

describe('utilityPickScore', () => {
  it('ranks recovery over setup over hazards over status over debuffs', () => {
    const recover = utilityPickScore(util('recover', { healing: 0.5, target: 'self' }), physical);
    const dance = utilityPickScore(
      util('swords-dance', { boosts: { attack: 2 }, target: 'self' }),
      physical,
    );
    const rocks = utilityPickScore(util('stealth-rock', { setsHazard: 'stealth-rock' }), physical);
    const wave = utilityPickScore(util('thunder-wave', { inflictStatus: 'paralysis' }), physical);
    const growl = utilityPickScore(
      util('growl', { boosts: { attack: -1 }, target: 'opponent' }),
      physical,
    );
    expect(recover).toBeGreaterThan(dance);
    expect(dance).toBeGreaterThan(rocks);
    expect(rocks).toBeGreaterThan(wave);
    expect(wave).toBeGreaterThan(growl);
    expect(growl).toBeLessThan(1.5);
    expect(utilityPickScore(util('splash'), physical)).toBe(0);
  });

  it('only values setup for the attack class the set uses', () => {
    const dance = util('swords-dance', { boosts: { attack: 2 }, target: 'self' });
    expect(utilityPickScore(dance, specialist)).toBeLessThan(1.5);
    expect(utilityPickScore(dance, specialist, [atk('slam')])).toBe(4);
  });
});

describe('pickMoveset', () => {
  it('picks STAB first, then coverage over a second move of the same type, plus one utility', () => {
    const set = pickMoveset(
      [
        atk('flamethrower', { type: 'fire', power: 90 }),
        atk('fire-blast', { type: 'fire', power: 110, accuracy: 85 }),
        atk('earthquake', { type: 'ground', power: 100 }),
        atk('rock-slide', { type: 'rock', power: 75, accuracy: 90 }),
        atk('explosion', { power: 250, selfKo: true }),
        util('growl', { boosts: { attack: -1 }, target: 'opponent' }),
        util('swords-dance', { boosts: { attack: 2 }, target: 'self' }),
      ],
      physical,
    );
    expect(set).toHaveLength(4);
    expect(set[0]!.type).toBe('fire');
    expect(set.map((m) => m.name)).toContain('earthquake');
    expect(set.map((m) => m.name)).not.toContain('explosion');
    expect(set[3]!.name).toBe('swords-dance');
  });

  it('takes four attacks when no utility move is worth a slot', () => {
    const set = pickMoveset(
      [
        atk('a', { type: 'fire' }),
        atk('b', { type: 'water' }),
        atk('c', { type: 'ground' }),
        atk('d', { type: 'rock' }),
        util('growl', { boosts: { attack: -1 }, target: 'opponent' }),
      ],
      physical,
    );
    expect(set.map((m) => m.name).sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('keeps variable-power moves and drops duplicates by name', () => {
    const kick = atk('low-kick', { type: 'fighting', power: 60, powerFn: 'target-weight' });
    const set = pickMoveset([kick, kick, atk('flare', { type: 'fire' })], physical);
    expect(set.map((m) => m.name)).toEqual(['flare', 'low-kick']);
  });

  it('falls back to utility moves when nothing deals damage', () => {
    const set = pickMoveset(
      [util('recover', { healing: 0.5, target: 'self' }), util('splash')],
      physical,
    );
    expect(set.map((m) => m.name)).toEqual(['recover']);
  });
});

describe('pickTeraType', () => {
  it('picks the strongest solid coverage type, else the primary type', () => {
    expect(
      pickTeraType(physical, [
        atk('flare', { type: 'fire' }),
        atk('quake', { type: 'ground', power: 100 }),
      ]),
    ).toBe('ground');
    expect(
      pickTeraType(physical, [atk('flare', { type: 'fire' }), atk('tap', { power: 40 })]),
    ).toBe('fire');
  });
});
