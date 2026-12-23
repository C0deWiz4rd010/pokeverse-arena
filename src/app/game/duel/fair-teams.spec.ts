import { describe, expect, it } from 'vitest';
import type { Trait } from '../../core/api/trait-index';
import { SeededRng } from '../../core/utils/rng';
import { POKEMON_TYPES } from '../../core/utils/type-chart';
import { fairPool, fairTeams, fillers } from './fair-teams';

function trait(id: number, over: Partial<Trait> = {}, sum = 480): Trait {
  const each = Math.floor(sum / 6);
  return {
    id,
    name: `mon-${id}`,
    types: [POKEMON_TYPES[id % POKEMON_TYPES.length]!],
    color: 'red',
    shape: 'ball',
    eggGroups: ['monster'],
    growth: 'medium',
    genderRate: 4,
    hatch: 20,
    capture: 45,
    legendary: false,
    mythical: false,
    baby: false,
    evolvesFrom: null,
    chain: Math.ceil(id / 2),
    palPark: null,
    height: 10,
    weight: 100,
    stats: [sum - 5 * each, each, each, each, each, each],
    ...over,
  };
}

const many = Array.from({ length: 160 }, (_, i) => trait(i + 1, {}, 440 + ((i * 7) % 101)));
const byId = new Map(many.map((t) => [t.id, t]));
const total = (id: number) => byId.get(id)!.stats.reduce((a, b) => a + b, 0);

describe('fairPool', () => {
  it('keeps only fully grown, ordinary species of middling strength', () => {
    const pool = fairPool([
      trait(1),
      trait(2, { evolvesFrom: 1 }),
      trait(3, { legendary: true }),
      trait(4, { mythical: true }),
      trait(5, { baby: true }),
      trait(6, {}, 439),
      trait(7, {}, 541),
      trait(8, {}, 440),
    ]);
    expect(pool.map((t) => t.id)).toEqual([2, 8]);
  });
});

describe('fairTeams', () => {
  it('gives the same teams for the same seed', () => {
    const roll = (seed: string) => fairTeams(many, new SeededRng(seed), 6);
    expect(roll('a')).toEqual(roll('a'));
    expect(roll('a')).not.toEqual(roll('b'));
  });

  it.each([3, 6])('keeps to its rules with teams of %i', (size) => {
    for (let seed = 0; seed < 200; seed++) {
      const teams = fairTeams(many, new SeededRng(seed), size);
      expect(new Set(teams.flat()).size).toBe(size * 2);
      for (const team of teams) {
        const mons = team.map((id) => byId.get(id)!);
        expect(new Set(mons.map((t) => t.chain)).size).toBe(size);
        expect(new Set(mons.map((t) => t.types[0])).size).toBe(size);
      }
      teams[0].forEach((id, i) => {
        expect(Math.abs(total(id) - total(teams[1][i]!))).toBeLessThanOrEqual(15);
      });
    }
  });
});

describe('fillers', () => {
  it('fills the free places without repeating anyone', () => {
    const added = fillers(many, new SeededRng(1), 6, [10, 10001], new Set([20]));
    expect(added).toHaveLength(4);
    expect(new Set([...added, 10, 20]).size).toBe(6);
    expect(fillers(many, new SeededRng(1), 3, [1, 2, 3], new Set())).toEqual([]);
  });

  it('gives up on variety before it leaves a place empty', () => {
    const fire = [1, 2, 3].map((id) => trait(id, { types: ['fire'], chain: 1 }));
    expect(fillers(fire, new SeededRng(1), 3, [], new Set())).toHaveLength(3);
  });
});
