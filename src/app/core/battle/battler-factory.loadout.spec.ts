import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PokeApiClient } from '../api/pokeapi.client';
import type { MoveDto, PokemonDto } from '../dto/pokeapi.dto';
import { natureByName } from '../utils/natures';
import { quickStats } from '../utils/stat-calculator';
import { BattlerFactory, baseStatsOf } from './battler-factory';
import { resolveLoadout } from './loadout';

const named = (name: string) => ({ name, url: '' });

function moveDto(
  name: string,
  power: number | null,
  type = 'normal',
  cls: 'physical' | 'special' | 'status' = 'physical',
): MoveDto {
  return {
    id: 1,
    name,
    accuracy: 100,
    power,
    pp: 10,
    priority: 0,
    type: named(type),
    damage_class: named(cls),
    effect_chance: null,
    effect_entries: [],
    flavor_text_entries: [],
    meta: null,
  };
}

const levelUp = {
  level_learned_at: 1,
  move_learn_method: named('level-up'),
  version_group: named('x'),
};

function pikachu(): PokemonDto {
  const stats = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'];
  return {
    id: 25,
    name: 'pikachu',
    height: 4,
    weight: 60,
    base_experience: 112,
    order: 1,
    is_default: true,
    sprites: { front_default: null, front_shiny: null, back_default: null, back_shiny: null },
    types: [{ slot: 1, type: named('electric') }],
    abilities: [
      { ability: named('static'), is_hidden: false, slot: 1 },
      { ability: named('volt-absorb'), is_hidden: true, slot: 3 },
    ],
    stats: stats.map((s, i) => ({ base_stat: 40 + i * 10, effort: 0, stat: named(s) })),
    moves: ['thunderbolt', 'quick-attack', 'growl'].map((m) => ({
      move: named(m),
      version_group_details: [levelUp],
    })),
    species: named('pikachu'),
  };
}

describe('BattlerFactory.fromLoadout', () => {
  let factory: BattlerFactory;
  let moves: Record<string, MoveDto>;
  let api: { pokemon: ReturnType<typeof vi.fn>; move: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    moves = {
      thunderbolt: moveDto('thunderbolt', 90, 'electric', 'special'),
      'quick-attack': moveDto('quick-attack', 40),
      growl: moveDto('growl', null, 'normal', 'status'),
      'iron-tail': moveDto('iron-tail', 100, 'steel'),
    };
    api = {
      pokemon: vi.fn(() => Promise.resolve(pikachu())),
      move: vi.fn((name: string) =>
        moves[name] ? Promise.resolve(moves[name]) : Promise.reject(new Error('404')),
      ),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: PokeApiClient, useValue: api }] });
    factory = TestBed.inject(BattlerFactory);
  });

  it('applies the chosen moves, ability, nature and nickname', async () => {
    const b = await factory.fromLoadout(
      resolveLoadout({
        id: 25,
        nickname: ' Sparky ',
        ability: 'volt-absorb',
        moves: ['iron-tail', 'thunderbolt'],
        level: 40,
        natureName: 'Modest',
      }),
    );
    expect(b.name).toBe('Sparky');
    expect(b.level).toBe(40);
    expect(b.ability).toBe('volt-absorb');
    expect(b.moves.map((m) => m.name)).toEqual(['iron-tail', 'thunderbolt']);
    expect(b.stats).toEqual(quickStats(baseStatsOf(pikachu()), 40, natureByName('Modest')));
    expect(b.types).toEqual(['electric']);
  });

  it('lets the mode dictate the level', async () => {
    const b = await factory.fromLoadout({ id: 25, level: 12, moves: ['thunderbolt'] }, 75);
    expect(b.level).toBe(75);
    expect(b.stats).toEqual(quickStats(baseStatsOf(pikachu()), 75));
  });

  it('falls back to the default set when no chosen move can deal damage', async () => {
    const b = await factory.fromLoadout({ id: 25, moves: ['growl', 'not-a-move'] }, 50);
    expect(b.moves.some((m) => m.name === 'thunderbolt')).toBe(true);
    expect(b.name).toBe('pikachu');
  });

  it('skips unknown moves but keeps the valid ones', async () => {
    const b = await factory.fromLoadout({ id: 25, moves: ['not-a-move', 'quick-attack'] }, 50);
    expect(b.moves.map((m) => m.name)).toEqual(['quick-attack']);
  });

  it('ignores an ability the engine does not model', async () => {
    const b = await factory.fromLoadout({ id: 25, ability: 'made-up', moves: ['thunderbolt'] });
    expect(b.ability).toBe('static');
  });

  it('names the default moves for a new loadout', async () => {
    const names = await factory.defaultMoveNames(pikachu());
    expect(names).toContain('thunderbolt');
    expect(names).not.toContain('struggle');
  });
});
