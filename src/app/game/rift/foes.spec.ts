import { emptyRoom, fixtureHero } from '../../../testing/rift-replay';
import { POKEMON_TYPES } from '../../core/utils/type-chart';
import { WARNING_MIN } from './areas';
import { ELITE, typeOfCode } from './codes';
import { BOSSES, FOES } from './data/kits';
import {
  ARCHETYPES,
  ARCHETYPE_OF,
  FAR,
  NEAR,
  SPEED,
  attackType,
  enterFoe,
  foeHp,
  speciesIn,
  speciesOf,
} from './foes';
import type { ArchetypeId, RoomSpec } from './types';
import { FOE_CAP, KIND, createWorld } from './world';

const KINDS = Object.keys(ARCHETYPES) as ArchetypeId[];
const world = (zone: RoomSpec['zone']) =>
  createWorld({ ...emptyRoom(21, 21), zone }, fixtureHero(), 'foes');

describe('the table of foes', () => {
  it('has the rows of the contract', () => {
    const rows = KINDS.map((kind) => {
      const { zone, points, hp, speed, warning } = ARCHETYPES[kind];
      return [kind, zone + 1, points, hp, speed, warning];
    });
    expect(rows).toEqual([
      ['swarmer', 1, 1, 60, 60, 36],
      ['runner', 1, 2, 140, 56, 42],
      ['shooter', 1, 2, 110, 40, 36],
      ['thrower', 2, 3, 150, 36, 54],
      ['guard', 2, 4, 320, 32, 48],
      ['caller', 3, 5, 220, 36, 72],
    ]);
  });

  it('is whole numbers, warns long enough and keeps distances that make sense', () => {
    for (const [kind, row] of Object.entries(ARCHETYPES)) {
      for (const value of Object.values(row)) expect(Number.isInteger(value), kind).toBe(true);
      expect(row.warning, kind).toBeGreaterThanOrEqual(WARNING_MIN);
      expect(row.near, kind).toBeLessThan(row.far);
      // Slower than the slowest of you, so that everybody can get away.
      expect(row.speed, kind).toBeLessThan(75);
      const code = KIND[kind as ArchetypeId];
      expect(ARCHETYPE_OF[code]).toBe(row);
      expect([SPEED[code], NEAR[code], FAR[code]]).toEqual([row.speed, row.near, row.far]);
    }
  });

  it('has the pace of the bosses too, but nothing else about them', () => {
    for (const { slug, speed } of BOSSES) {
      expect(ARCHETYPE_OF[KIND[slug]], slug).toBeUndefined();
      expect([SPEED[KIND[slug]], NEAR[KIND[slug]], FAR[KIND[slug]]]).toEqual([speed, 0, 1280]);
    }
  });

  it('gives more HP in later zones', () => {
    expect(([0, 1, 2] as const).map((zone) => foeHp('runner', zone))).toEqual([140, 196, 252]);
    expect(([0, 1, 2] as const).map((zone) => foeHp('swarmer', zone))).toEqual([60, 84, 108]);
  });
});

describe('the species', () => {
  it('play every kind from its first zone on', () => {
    for (const zone of [0, 1, 2] as const) {
      for (const kind of KINDS) {
        const some = speciesOf(zone, kind);
        expect(some.length > 0, `${kind} in zone ${zone}`).toBe(ARCHETYPES[kind].zone <= zone);
        expect(speciesIn(zone)).toEqual(expect.arrayContaining([...some]));
      }
    }
    expect([0, 1, 2].flatMap((zone) => speciesIn(zone as 0))).toHaveLength(FOES.length);
  });

  it('attack with their first type, unless the data says otherwise', () => {
    expect(typeOfCode(attackType(74))).toBe('rock');
    expect(typeOfCode(attackType(84))).toBe('flying');
    expect(typeOfCode(attackType(9999))).toBe('normal');
    for (const { species } of FOES)
      expect(POKEMON_TYPES).toContain(typeOfCode(attackType(species)));
  });
});

describe('a foe that enters', () => {
  it('has the HP of its zone, its points and a moment to look around', () => {
    const w = world(1);
    const all = Array.from({ length: 20 }, () => enterFoe(w, KIND.guard, 703, 3000, 3000, 0, 4));
    const { foe } = w;
    expect([foe.hp[0], foe.maxHp[0], foe.points[0], foe.elite[0], foe.shield[0]]).toEqual([
      448, 448, 4, 0, 0,
    ]);
    const waits = all.map((i) => foe.cd[i]!);
    expect(Math.min(...waits)).toBeGreaterThanOrEqual(30);
    // Not all at the same moment.
    expect(new Set(waits).size).toBeGreaterThan(10);
  });

  it('is four times as tough as an elite, one of them behind a shield', () => {
    const w = world(0);
    const [swift, shield, split] = [ELITE.swift, ELITE.shield, ELITE.split].map((elite) =>
      enterFoe(w, KIND.runner, 19, 3000, 3000, elite, 2),
    ) as [number, number, number];
    expect([swift, shield, split].map((i) => w.foe.hp[i])).toEqual([560, 560, 560]);
    expect([swift, shield, split].map((i) => w.foe.shield[i])).toEqual([0, 168, 0]);
  });

  it('has the HP of its own table as a boss, whatever the zone', () => {
    for (const { slug, species, hp } of BOSSES) {
      const w = world(1);
      const i = enterFoe(w, KIND[slug], species, 5000, 5000, 0, 0);
      expect([w.foe.hp[i], w.foe.maxHp[i], w.foe.species[i]]).toEqual([hp, hp, species]);
      // It begins when its room says so.
      expect(w.foe.phase[i]).toBe(0);
    }
  });

  it('does not enter a full pool', () => {
    const w = world(0);
    for (let i = 0; i < FOE_CAP; i++) enterFoe(w, KIND.swarmer, 10, 3000, 3000, 0, 1);
    expect(enterFoe(w, KIND.swarmer, 10, 3000, 3000, 0, 1)).toBe(-1);
  });
});
