import { describe, expect, it } from 'vitest';
import type { StatKey } from '../../core/utils/stat-calculator';
import { cpuAttack, cpuLoadout, coverageTypes } from './trainers';

const stats = (o: Partial<Record<StatKey, number>> = {}): Record<StatKey, number> => ({
  hp: 150,
  attack: 80,
  defense: 80,
  'special-attack': 130,
  'special-defense': 90,
  speed: 100,
  ...o,
});

describe('CPU tournament loadouts', () => {
  it('snapshot: a special Fire attacker gets real special moves, a role move, item and Tera', () => {
    const loadout = cpuLoadout(['fire'], stats());
    expect(loadout.moves.map((m) => m.name)).toEqual([
      'flamethrower',
      'earth-power',
      'ice-beam',
      'nasty-plot',
    ]);
    expect(loadout.moves.slice(0, 3).every((m) => m.damageClass === 'special')).toBe(true);
    expect(loadout.item).toBe('charcoal');
    expect(loadout.teraType).toBe('ground');
  });

  it('a special attacker’s STAB is special, a physical attacker’s is physical', () => {
    const psychic = cpuLoadout(['psychic'], stats());
    expect(psychic.moves[0]).toMatchObject({
      name: 'psychic',
      type: 'psychic',
      damageClass: 'special',
    });
    const brute = cpuLoadout(['psychic'], stats({ attack: 140, 'special-attack': 60 }));
    expect(brute.moves[0]).toMatchObject({ name: 'zen-headbutt', damageClass: 'physical' });
    expect(brute.moves.map((m) => m.name)).toContain('swords-dance');
  });

  it('every move has finite PP, so Struggle can happen on both sides', () => {
    const { moves } = cpuLoadout(['water', 'flying'], stats());
    expect(moves.length).toBe(4);
    expect(moves.every((m) => typeof m.pp === 'number' && m.pp > 0)).toBe(true);
    expect(moves.filter((m) => m.type === 'water' || m.type === 'flying')).toHaveLength(2);
  });

  it('walls carry Toxic and Leftovers; fast attackers a Life Orb', () => {
    const wall = cpuLoadout(
      ['steel'],
      stats({ hp: 200, defense: 180, 'special-defense': 160, speed: 30, 'special-attack': 60 }),
    );
    expect(wall.moves.map((m) => m.name)).toContain('toxic');
    expect(wall.item).toBe('leftovers');
    const speedy = cpuLoadout(['electric'], stats({ speed: 160 }));
    expect(speedy.item).toBe('life-orb');
  });

  it('falls back to Normal for an untyped Pokémon', () => {
    expect(cpuLoadout([], stats()).moves[0]).toMatchObject({ type: 'normal', name: 'hyper-voice' });
  });

  it('coverage picks the types the STABs miss', () => {
    expect(coverageTypes(['fire'], 2)).toEqual(['ground', 'ice']);
    expect(coverageTypes(['normal'], 0)).toEqual([]);
    expect(cpuAttack('ground', false)).toMatchObject({ name: 'earthquake', power: 100, pp: 10 });
  });
});
