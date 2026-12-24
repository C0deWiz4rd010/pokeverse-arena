import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { RecentPokemonService } from '../../core/recent/recent-pokemon.service';
import { appStore } from '../../core/storage/envelope-store';
import { readSpecies } from '../../game/progress/store';
import { PokemonDetailService } from './pokemon-detail.service';

const res = (name: string) => ({ name, url: '' });

const pokemonDto = {
  id: 25,
  name: 'pikachu',
  height: 4,
  weight: 60,
  base_experience: 112,
  order: 35,
  is_default: true,
  sprites: { front_default: null, front_shiny: null, back_default: null, back_shiny: null },
  types: [{ slot: 1, type: res('electric') }],
  abilities: [],
  stats: [{ base_stat: 35, effort: 0, stat: res('hp') }],
  moves: [],
  species: { name: 'pikachu', url: 'https://pokeapi.co/api/v2/pokemon-species/25/' },
};

const speciesDto = {
  id: 25,
  name: 'pikachu',
  order: 1,
  gender_rate: 4,
  capture_rate: 190,
  base_happiness: 50,
  is_baby: false,
  is_legendary: false,
  is_mythical: false,
  hatch_counter: 10,
  has_gender_differences: true,
  forms_switchable: false,
  growth_rate: null,
  egg_groups: [res('field')],
  color: res('yellow'),
  shape: null,
  habitat: null,
  generation: res('generation-i'),
  evolves_from_species: null,
  evolution_chain: { url: 'https://pokeapi.co/api/v2/evolution-chain/10/' },
  flavor_text_entries: [],
  genera: [],
  varieties: [],
};

const chainDto = {
  id: 10,
  chain: {
    is_baby: false,
    species: { name: 'pikachu', url: 'https://pokeapi.co/api/v2/pokemon-species/25/' },
    evolution_details: [],
    evolves_to: [],
  },
};

describe('PokemonDetailService', () => {
  let api: Record<string, Mock<(k: string | number) => Promise<unknown>>>;

  beforeEach(() => {
    localStorage.clear();
    api = {
      pokemon: vi.fn(() => Promise.resolve(pokemonDto)),
      species: vi.fn(() => Promise.resolve(speciesDto)),
      evolutionChain: vi.fn(() => Promise.resolve(chainDto)),
      ability: vi.fn(() =>
        Promise.resolve({
          id: 9,
          name: 'static',
          is_main_series: true,
          effect_entries: [{ effect: 'Long', short_effect: 'Short', language: res('en') }],
          flavor_text_entries: [],
        }),
      ),
      move: vi.fn(() =>
        Promise.resolve({
          id: 85,
          name: 'thunderbolt',
          accuracy: 100,
          power: 90,
          pp: 15,
          priority: 0,
          type: res('electric'),
          damage_class: res('special'),
          effect_chance: 10,
          effect_entries: [],
          flavor_text_entries: [],
          meta: null,
        }),
      ),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: PokeApiClient, useValue: api }] });
  });

  it('aggregates pokemon, species and evolution and records the visit', async () => {
    const svc = TestBed.inject(PokemonDetailService);
    const record = vi.spyOn(TestBed.inject(RecentPokemonService), 'record');
    const p = svc.load('pikachu');
    expect(svc.loading()).toBe(true);
    await p;
    expect(svc.loading()).toBe(false);
    expect(svc.error()).toBeNull();
    const st = svc.state()!;
    expect(st.pokemon.name).toBe('pikachu');
    expect(st.species.evolutionChainId).toBe(10);
    expect(st.evolution.name).toBe('pikachu');
    expect(api['pokemon']!).toHaveBeenCalledWith('pikachu');
    expect(api['species']!).toHaveBeenCalledWith(25);
    expect(api['evolutionChain']!).toHaveBeenCalledWith(10);
    expect(record).toHaveBeenCalledWith(25, 'pikachu');
  });

  it('marks the species on screen as seen, but not a form or an overtaken load', async () => {
    const svc = TestBed.inject(PokemonDetailService);
    api['pokemon']!.mockResolvedValueOnce({ ...pokemonDto, id: 1, name: 'bulbasaur' });
    const overtaken = svc.load('bulbasaur');
    await svc.load('pikachu');
    await overtaken;
    api['pokemon']!.mockResolvedValueOnce({ ...pokemonDto, id: 10080, name: 'pikachu-rock-star' });
    await svc.load(10080);
    expect(readSpecies(appStore)).toEqual({ 25: [1, 0, 0] });
  });

  it('sets an error and clears state when loading fails', async () => {
    const svc = TestBed.inject(PokemonDetailService);
    await svc.load(25);
    api['pokemon']!.mockRejectedValueOnce(new Error('404'));
    await svc.load(99999);
    expect(svc.state()).toBeNull();
    expect(svc.error()).toContain('Could not load');
    expect(svc.loading()).toBe(false);
  });

  it('ignores an older response that arrives after a newer one (rapid prev/next)', async () => {
    const svc = TestBed.inject(PokemonDetailService);
    let releaseFirst!: () => void;
    const gate = new Promise<void>((r) => (releaseFirst = r));
    api['pokemon']!.mockImplementation((k: string | number) =>
      k === 'first'
        ? gate.then(() => ({ ...pokemonDto, id: 1, name: 'bulbasaur' }))
        : Promise.resolve(pokemonDto),
    );
    const first = svc.load('first');
    const second = svc.load('pikachu');
    await second;
    expect(svc.state()?.pokemon.name).toBe('pikachu');
    // The first load is still running, but the newest one is done: not loading any more.
    expect(svc.loading()).toBe(false);
    releaseFirst();
    expect(await first).toBe(false);
    expect(svc.state()?.pokemon.name).toBe('pikachu');
    expect(svc.loading()).toBe(false);
  });

  it('keeps loading true until the newest of two overlapping loads finishes', async () => {
    const svc = TestBed.inject(PokemonDetailService);
    let releaseSecond!: () => void;
    const gate = new Promise<void>((r) => (releaseSecond = r));
    api['pokemon']!.mockImplementation((k: string | number) =>
      k === 'second' ? gate.then(() => pokemonDto) : Promise.resolve(pokemonDto),
    );
    const first = svc.load('pikachu');
    const second = svc.load('second');
    expect(await first).toBe(false);
    expect(svc.loading()).toBe(true);
    releaseSecond();
    expect(await second).toBe(true);
    expect(svc.loading()).toBe(false);
  });

  it('keeps the previous Pokémon visible while the next one loads', async () => {
    const svc = TestBed.inject(PokemonDetailService);
    await svc.load('pikachu');
    const next = svc.load('pikachu');
    expect(svc.state()?.pokemon.name).toBe('pikachu');
    expect(svc.loading()).toBe(true);
    await next;
  });

  it('maps lazily-loaded abilities and moves', async () => {
    const svc = TestBed.inject(PokemonDetailService);
    expect(await svc.ability('static')).toMatchObject({ effect: 'Long', shortEffect: 'Short' });
    expect(await svc.move('thunderbolt')).toMatchObject({
      type: 'electric',
      damageClass: 'special',
    });
  });
});
