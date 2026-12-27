import namesFile from '../../../../../public/data/species-names-de.json';
import traitsFile from '../../../../../public/data/traits.json';
import { POKEMON_TYPES, effectiveness } from '../../../core/utils/type-chart';
import { kitOf } from '../kit';
import type { ArchetypeId, MoveShape } from '../types';
import { BOSSES, FOES, KITS } from './kits';
import { RIFT_DATA, rawMove, speciesBase } from './rift-data';
import learnsFile from './rift-learns.json';

const SHAPES: readonly MoveShape[] = [
  'shot',
  'fan',
  'cone',
  'lane',
  'blast',
  'ring',
  'dash',
  'patch',
];
const CAST = [...KITS, ...FOES, ...BOSSES];
const kits = KITS.map((def) => ({ def, slug: def.slug, kit: kitOf(def.species)! }));

describe('the generated data', () => {
  it('has exactly what kits.ts names', () => {
    const moves = new Set(KITS.flatMap((def) => def.moves.map(([slug]) => slug)));
    expect(Object.keys(RIFT_DATA.moves)).toEqual([...moves].sort());
    const species = CAST.map((entry) => entry.species).sort((a, b) => a - b);
    expect(Object.keys(RIFT_DATA.species).map(Number)).toEqual(species);
    expect(new Set(species).size).toBe(species.length);
  });

  it('was checked against the learnset for the current moves', () => {
    const learns: Readonly<Record<string, readonly string[]>> = learnsFile;
    expect(Object.keys(learns)).toHaveLength(KITS.length);
    for (const { species, slug, moves } of KITS) {
      expect(learns[species], slug).toEqual(moves.map(([move]) => move));
    }
  });

  it('has the types and base stats of the Pokédex', () => {
    for (const { species, slug } of CAST) {
      const at = species - 1;
      // The Pokédex calls Giratina by the name of its form.
      expect([slug, `${slug}-altered`]).toContain(traitsFile.names[at]);
      const { types, base } = speciesBase(species)!;
      expect(types, slug).toEqual(traitsFile.t[at]!.map((i) => traitsFile.types[i]));
      expect(Object.values(base), slug).toEqual(traitsFile.stats[at]);
    }
  });

  it('stays small', async () => {
    const specifier = 'node:fs';
    const fs = (await import(/* @vite-ignore */ specifier)) as {
      statSync(path: string): { size: number };
    };
    expect(fs.statSync('src/app/game/rift/data/rift-data.json').size).toBeLessThanOrEqual(12_000);
  });

  it('says so when a move is missing', () => {
    expect(() => rawMove('splash')).toThrow('gen-rift-data');
    expect(speciesBase(2)).toBeNull();
  });

  it('has a German name for every move and species', () => {
    const moves: Readonly<Record<string, string>> = namesFile.moves;
    for (const slug of Object.keys(RIFT_DATA.moves)) expect(moves[slug], slug).toBeTruthy();
    for (const { species, slug } of CAST) expect(namesFile.de[species - 1], slug).toBeTruthy();
  });
});

describe('the playable Pokémon', () => {
  it('are 18, one for each first type, six of them free', () => {
    expect(KITS).toHaveLength(18);
    expect(kits.map(({ kit }) => kit.types[0]).sort()).toEqual([...POKEMON_TYPES].sort());
    expect(KITS.filter((def) => def.free)).toHaveLength(6);
  });

  it.each(kits)('$slug has valid stats and attacks', ({ kit }) => {
    const { hp, ...others } = kit.stats;
    expect(hp).toBeGreaterThanOrEqual(125);
    expect(hp).toBeLessThanOrEqual(195);
    for (const value of Object.values(others)) {
      expect(value).toBeGreaterThanOrEqual(70);
      expect(value).toBeLessThanOrEqual(140);
    }
    expect(kit.moves).toHaveLength(4);
    expect(new Set(kit.moves.map((m) => m.slug)).size).toBe(4);
    for (const move of kit.moves) {
      expect(POKEMON_TYPES).toContain(move.type);
      expect(SHAPES).toContain(move.shape);
      expect(move.power > 0 || move.ailment !== undefined).toBe(true);
      const numbers = [move.power, move.cooldown, move.windup, move.drain, move.recoil];
      for (const n of numbers) expect(Number.isInteger(n) && n >= 0).toBe(true);
    }
  });

  it.each(kits)('$slug starts with a quick attack of its own type', ({ kit }) => {
    const first = kit.moves[0]!;
    expect(kit.types).toContain(first.type);
    expect(first.power).toBeGreaterThanOrEqual(35);
    expect(first.power).toBeLessThanOrEqual(60);
    expect(first.cooldown).toBe(14 + Math.trunc((first.power * 2) / 5));
    // It repeats while held: it neither moves you nor fills the floor.
    expect(['dash', 'patch']).not.toContain(first.shape);
  });

  it.each(kits)('$slug has three slower attacks, the quickest first', ({ kit }) => {
    const others = kit.moves.slice(1);
    for (const move of others) {
      const { priority } = rawMove(move.slug);
      const ticks = Math.min(420, Math.max(120, 90 + (move.power - 40) * 3));
      expect(move.cooldown, move.slug).toBe(priority > 0 ? Math.trunc(ticks * 0.8) : ticks);
    }
    const cooldowns = others.map((m) => m.cooldown);
    expect(cooldowns).toEqual([...cooldowns].sort((a, b) => a - b));
  });

  it.each(kits)('$slug has variety and fights with its better side', ({ kit }) => {
    expect(new Set(kit.moves.map((m) => m.shape)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(kit.moves.map((m) => m.type)).size).toBeGreaterThanOrEqual(2);
    const damaging = kit.moves.filter((m) => m.power > 0);
    expect(damaging.length).toBeGreaterThanOrEqual(3);
    expect(damaging.filter((m) => kit.types.includes(m.type)).length).toBeGreaterThanOrEqual(2);
    const { attack, 'special-attack': special } = kit.stats;
    for (const move of damaging) {
      const used = move.special ? special : attack;
      expect(used / Math.max(attack, special), move.slug).toBeGreaterThan(0.75);
    }
  });

  it.each(kits)('$slug can hurt every boss', ({ kit }) => {
    for (const boss of BOSSES) {
      const { types } = speciesBase(boss.species)!;
      const best = kit.moves
        .filter((m) => m.power > 0)
        .map((m) => effectiveness(m.type, types))
        .sort((a, b) => b - a)[0];
      expect(best, boss.slug).toBeGreaterThanOrEqual(1);
    }
  });

  it('use every shape, and the free six all play differently', () => {
    for (const shape of SHAPES) {
      const users = KITS.filter((def) => def.moves.some((move) => move[1] === shape));
      expect(users.length, shape).toBeGreaterThanOrEqual(3);
    }
    const free = KITS.filter((def) => def.free).map((def) => def.moves.map(([, s]) => s).sort());
    expect(new Set(free.map((shapes) => shapes.join())).size).toBe(6);
  });
});

describe('the foes', () => {
  it('fill every zone with the archetypes that may appear there', () => {
    const from: Readonly<Record<ArchetypeId, number>> = {
      swarmer: 0,
      runner: 0,
      shooter: 0,
      thrower: 1,
      guard: 1,
      caller: 2,
    };
    for (const zone of [0, 1, 2]) {
      const here = new Set(FOES.filter((f) => f.zone === zone).map((f) => f.kind));
      const allowed = Object.entries(from).filter(([, first]) => first <= zone);
      expect([...here].sort()).toEqual(allowed.map(([kind]) => kind).sort());
    }
    expect(FOES).toHaveLength(20);
  });

  it('end each zone with its boss', () => {
    expect(BOSSES.map((b) => [b.zone, b.slug])).toEqual([
      [0, 'snorlax'],
      [1, 'steelix'],
      [2, 'giratina'],
    ]);
  });
});
