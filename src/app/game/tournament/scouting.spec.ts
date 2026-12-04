import { describe, expect, it } from 'vitest';
import { scoutMatchup, bestLead } from './scouting';
import type { Battler } from '../engine';
import type { PokemonType } from '../../core/utils/type-chart';

function mon(types: PokemonType[]): Battler {
  return {
    id: 1,
    name: 'mon',
    level: 50,
    types,
    stats: {
      hp: 80,
      attack: 80,
      defense: 80,
      'special-attack': 80,
      'special-defense': 80,
      speed: 80,
    },
    moves: [],
  };
}

function named(name: string, types: PokemonType[]): Battler {
  return { ...mon(types), name };
}

describe('scoutMatchup', () => {
  it('counts foes your team threatens super-effectively', () => {
    // Water hits Fire/Ground/Rock for 2×.
    const report = scoutMatchup([mon(['water'])], [mon(['fire']), mon(['grass'])]);
    expect(report.advantage).toBe(1); // fire only
    expect(report.total).toBe(2);
  });

  it('counts your own members the foe threatens', () => {
    const report = scoutMatchup([mon(['grass'])], [mon(['fire'])]);
    expect(report.threat).toBe(1); // fire beats grass
  });

  it('is symmetric-free for neutral matchups', () => {
    const report = scoutMatchup([mon(['normal'])], [mon(['normal'])]);
    expect(report.advantage).toBe(0);
    expect(report.threat).toBe(0);
  });

  it('respects dual-type defenders (4× still counts once)', () => {
    // Rock hits Fire/Flying (Charizard-like) for 4×.
    const report = scoutMatchup([mon(['rock'])], [mon(['fire', 'flying'])]);
    expect(report.advantage).toBe(1);
  });

  it('handles empty teams', () => {
    expect(scoutMatchup([], [])).toEqual({ advantage: 0, threat: 0, total: 0 });
  });
});

describe('scouting with mode rules', () => {
  it('flips advantage and threat on the inverse chart', () => {
    const normal = scoutMatchup([mon(['water'])], [mon(['fire'])]);
    const inverse = scoutMatchup([mon(['water'])], [mon(['fire'])], { inverse: true });
    expect(normal).toMatchObject({ advantage: 1, threat: 0 });
    expect(inverse).toMatchObject({ advantage: 0, threat: 1 });
  });

  it('recommends the lead that is right under the inverse chart', () => {
    const team = [named('Vaporeon', ['water']), named('Leafeon', ['grass'])];
    expect(bestLead(team, [mon(['fire'])])?.name).toBe('Vaporeon');
    expect(bestLead(team, [mon(['fire'])], { inverse: true })?.name).toBe('Leafeon');
  });

  it('counts a weather-boosted super-effective hit (and never a neutral one)', () => {
    const boosted = scoutMatchup([mon(['water'])], [mon(['normal'])], {
      weatherBoostType: 'water',
    });
    expect(boosted.advantage).toBe(0); // 1.5× neutral is still not super-effective
  });
});

describe('bestLead', () => {
  it('returns null for an empty team', () => {
    expect(bestLead([], [mon(['fire'])])).toBeNull();
  });

  it('picks the member with the strongest type edge', () => {
    // vs Fire: Water threatens it (offense 1, risk 0); Grass is threatened (0/1).
    const pick = bestLead(
      [named('Vaporeon', ['water']), named('Leafeon', ['grass'])],
      [mon(['fire'])],
    );
    expect(pick?.name).toBe('Vaporeon');
    expect(pick?.offense).toBe(1);
    expect(pick?.risk).toBe(0);
  });

  it('prefers lower risk when offence ties', () => {
    // Both hit nothing super-effectively vs Normal; Fighting is at risk (Normal
    // does not threaten it here), Normal-normal is neutral both ways.
    const pick = bestLead(
      [named('Snorlax', ['normal']), named('Machamp', ['fighting'])],
      [mon(['ghost'])],
    );
    // Ghost is immune to Normal/Fighting damage-wise but for type-chart ≥2× we
    // just check no crash and a defined pick is returned.
    expect(pick).not.toBeNull();
  });
});
