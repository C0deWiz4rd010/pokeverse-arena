import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { BattlerFactory } from '../../core/battle/battler-factory';
import type { MoveDto, PokemonDto } from '../../core/dto/pokeapi.dto';
import type { BattleMove, Battler } from '../../game/engine/battle-types';
import { PokedexService } from '../pokedex/pokedex.service';
import { TeamBuilderService } from '../team-builder/team-builder.service';
import { DamageCalcComponent } from './damage-calc';

const tackle: BattleMove = {
  name: 'tackle',
  type: 'normal',
  power: 40,
  accuracy: 100,
  damageClass: 'physical',
};

const NAMES = ['', 'bulbasaur', 'ivysaur'];

const dto = (id: number): PokemonDto =>
  ({
    id,
    name: NAMES[id],
    abilities: [{ slot: 1, is_hidden: false, ability: { name: 'overgrow', url: '' } }],
    stats: ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'].map((n) => ({
      base_stat: 60,
      effort: 0,
      stat: { name: n, url: '' },
    })),
    moves: [{ move: { name: 'growl', url: '' }, version_group_details: [] }],
  }) as unknown as PokemonDto;

const battlerOf = (d: PokemonDto): Battler => ({
  id: d.id,
  name: d.name,
  level: 50,
  types: ['grass'],
  stats: {
    hp: 135,
    attack: 80,
    defense: 80,
    'special-attack': 80,
    'special-defense': 80,
    speed: 80,
  },
  moves: [tackle],
});

async function setup(query: Record<string, string>, offline = false) {
  const api = {
    pokemon: vi.fn((id: number | string) =>
      offline ? Promise.reject(new Error('offline')) : Promise.resolve(dto(Number(id))),
    ),
    move: vi.fn(() =>
      Promise.resolve({
        name: 'growl',
        type: { name: 'normal' },
        damage_class: { name: 'status' },
        power: null,
        accuracy: 100,
      } as unknown as MoveDto),
    ),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
      },
      { provide: PokeApiClient, useValue: api },
      {
        provide: BattlerFactory,
        useValue: { buildBattlerFromDto: (d: PokemonDto) => Promise.resolve(battlerOf(d)) },
      },
      {
        provide: PokedexService,
        useValue: { names: () => [], ensureLoaded: () => Promise.resolve() },
      },
      {
        provide: TeamBuilderService,
        useValue: { ready: Promise.resolve(), stored: () => [], team: () => [] },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(DamageCalcComponent);
  const el = fixture.nativeElement as HTMLElement;
  await fixture.whenStable();
  return { fixture, el, api, navigate };
}

const sentence = (el: HTMLElement) => el.querySelector('.sentence')!.textContent!.trim();

describe('DamageCalcComponent', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('asks for a pair without a query', async () => {
    const { el, api } = await setup({});
    expect(el.textContent).toContain('Choose an attacker, a target and a move.');
    expect(api.pokemon).not.toHaveBeenCalled();
  });

  it('fills both sides from the query and keeps it in the address', async () => {
    const { el, navigate } = await setup({ a: '1', d: '2' });
    expect(sentence(el)).toContain('Tackle');
    expect(el.querySelector('.damage')!.textContent).toMatch(/\d+–\d+ damage/);
    expect(navigate.mock.lastCall![1]).toMatchObject({
      queryParams: { a: 1, d: 2, m: 'tackle' },
      replaceUrl: true,
    });
  });

  it('takes a learnable move from the query', async () => {
    const { el } = await setup({ a: '1', d: '2', m: 'growl' });
    expect(sentence(el)).toBe('Growl does no damage.');
    expect(el.querySelector('.damage')).toBeNull();
  });

  it('ignores a hostile query', async () => {
    const { api } = await setup({ a: '../1', d: '99999', slot: '9', m: '<b>' });
    expect(api.pokemon).not.toHaveBeenCalled();
  });

  it('offers to try again when a Pokémon cannot be loaded', async () => {
    const { el, api, fixture } = await setup({ a: '1' }, true);
    const retry = [...el.querySelectorAll('button')].find((b) =>
      b.textContent!.includes('Try again'),
    )!;
    api.pokemon.mockImplementation((id) => Promise.resolve(dto(Number(id))));
    retry.click();
    await fixture.whenStable();
    expect(el.querySelector('.who .name')!.textContent).toContain('Bulbasaur');
  });
});
