import { describe, expect, it } from 'vitest';
import shipped from '../../../../public/data/traits.json';
import { parseTraits } from '../../core/api/trait-index';
import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import { rateTeam } from './team-rating';
import {
  buildPool,
  diagnose,
  suggest,
  teamValue,
  type Candidate,
  type DoctorMember,
} from './team-doctor';

const member = (id: number, types: PokemonType[], speed = 80): DoctorMember => ({
  uid: `m${id}`,
  speciesId: id,
  name: `mon-${id}`,
  types,
  stats: [80, 80, 80, 80, 80, speed],
});
const candidate = (id: number, types: PokemonType[], speed = 80, hp = 80): Candidate => ({
  id,
  speciesId: id,
  slug: `mon-${id}`,
  types,
  stats: [hp, 80, 80, 80, 80, speed],
});

const birds = [member(1, ['flying']), member(2, ['fire', 'flying']), member(3, ['bug'])];
const traits = parseTraits(shipped);
const pool = buildPool(traits, { caught: null, evolvedOnly: true, legendary: false });

describe('diagnose', () => {
  it('puts unanswered shared weaknesses first, then gaps, then speed', () => {
    const findings = diagnose(birds);
    expect(findings[0]).toEqual({
      kind: 'shared-weakness',
      type: 'rock',
      uids: ['m1', 'm2', 'm3'],
      resisted: false,
    });
    expect(findings.map((f) => f.kind).slice(-2)).toEqual(['coverage-gap', 'no-fast']);
  });

  it('calls a team slow only from three members on', () => {
    expect(diagnose(birds.slice(0, 2)).some((f) => f.kind === 'no-fast')).toBe(false);
    expect(diagnose([...birds, member(4, ['normal'], 130)]).at(-1)!.kind).toBe('coverage-gap');
    expect(diagnose([])).toEqual([]);
  });
});

describe('teamValue', () => {
  it('rewards removing a stacked weakness that the score ignores', () => {
    const stacked = [member(1, ['rock']), member(2, ['grass']), member(3, ['grass'])];
    const twice = [...stacked, member(4, ['grass'])];
    expect(rateTeam(twice).score).toBe(rateTeam(stacked).score);
    expect(teamValue(twice)).toBeLessThan(teamValue(stacked));
  });
});

describe('suggest', () => {
  it('joins a free slot and only replaces in a full team', () => {
    const joined = suggest(birds, pool, null);
    expect(joined).toHaveLength(3);
    expect(joined.every((s) => s.replaces === null && s.gain > 0 && s.fixes.length)).toBe(true);

    const six = [...birds, member(4, ['ice']), member(5, ['bug']), member(6, ['grass'])];
    const swaps = suggest(six, pool, null);
    expect(swaps.length).toBeGreaterThan(0);
    expect(swaps.every((s) => six.some((m) => m.uid === s.replaces))).toBe(true);
  });

  it('never offers a species the team has, one per typing, and is deterministic', () => {
    const owned = [member(6, ['fire', 'flying']), member(12, ['bug', 'flying'])];
    const found = suggest(owned, pool, null, 20);
    expect(found.map((s) => s.candidate.speciesId)).not.toContain(6);
    expect(new Set(found.map((s) => [...s.candidate.types].sort().join())).size).toBe(found.length);
    expect(suggest(owned, pool, null, 20)).toEqual(found);
  });

  it('answers the focused finding', () => {
    const findings = diagnose(birds);
    for (const s of suggest(birds, pool, findings[0]!)) {
      expect(s.change.newResists).toContain('rock');
    }
    const speed = suggest(birds, pool, findings.at(-1)!);
    expect(speed.length).toBeGreaterThan(0);
    expect(speed.every((s) => s.candidate.stats[5]! >= 100)).toBe(true);
  });

  it('takes the stronger of two equal typings', () => {
    const [best] = suggest(
      birds,
      [candidate(10, ['steel']), candidate(11, ['steel'], 80, 90)],
      null,
    );
    expect(best!.candidate.id).toBe(11);
  });

  it('names a shared weakness that gets one member worse', () => {
    const team = [
      member(1, ['normal']),
      member(2, ['ice']),
      member(3, ['bug']),
      member(4, ['psychic']),
    ];
    const iron = candidate(990, ['ground', 'steel']);
    const [best] = suggest(team, [iron], null);
    expect(best!.change.weaknessBefore.fire).toBe(2);
    expect(best!.change.worseSharedWeak).toEqual(['fire', 'fighting']);
    expect(best!.change.newSharedWeak).not.toContain('fire');
    // Every rise to a shared weakness is on one of the two lists.
    for (const { change } of suggest(birds, pool, null, 50)) {
      for (const type of POKEMON_TYPES) {
        const after = change.weaknessAfter[type];
        const worse = after >= 2 && after > change.weaknessBefore[type];
        expect([...change.newSharedWeak, ...change.worseSharedWeak].includes(type)).toBe(worse);
      }
    }
  });

  it('has nothing to say about an empty pool or an empty team', () => {
    expect(suggest(birds, [], null)).toEqual([]);
    expect(suggest([], pool, null)).toEqual([]);
  });
});

describe('buildPool', () => {
  const all = { caught: null, evolvedOnly: false, legendary: true };

  it('filters by caught, evolution and legendary', () => {
    expect(buildPool(traits, all)).toHaveLength(traits.length);
    expect(pool.map((c) => c.slug)).toContain('charizard');
    expect(pool.map((c) => c.slug)).not.toContain('charmander');
    expect(pool.map((c) => c.slug)).not.toContain('mewtwo');
    expect(buildPool(traits, { ...all, caught: new Set([25]) }).map((c) => c.id)).toEqual([25]);
  });
});
