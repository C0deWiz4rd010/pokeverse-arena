import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { appStore } from '../../core/storage/envelope-store';
import { SaveService } from '../../core/storage/save.service';
import { CryService } from '../../core/audio/cry.service';
import type { GenerationDto, PokemonDto } from '../../core/dto/pokeapi.dto';
import { CollectionService } from '../../core/collection/collection.service';
import { readJournal } from '../../game/progress/store';
import { REGIONS } from '../../game/world/regions';
import { THROW_MS, WorldService } from './world.service';

const KANTO = REGIONS[0]!;
const JOHTO = REGIONS[1]!;

const species = (name: string, id: number) => ({
  name,
  url: `https://pokeapi.co/api/v2/pokemon-species/${id}/`,
});

function generation(): GenerationDto {
  return {
    id: 1,
    name: 'generation-i',
    main_region: { name: 'kanto', url: '' },
    pokemon_species: [
      species('pikachu', 25),
      species('bulbasaur', 1),
      species('ghost', 0),
      species('far-future', 5000),
      species('charmander', 4),
    ],
  };
}

function pokemonDto(id: number, name: string): PokemonDto {
  return { id, name } as unknown as PokemonDto;
}

describe('WorldService', () => {
  let api: { generation: ReturnType<typeof vi.fn>; pokemon: ReturnType<typeof vi.fn> };
  let cry: { play: ReturnType<typeof vi.fn> };

  function create(): WorldService {
    TestBed.configureTestingModule({
      providers: [
        { provide: PokeApiClient, useValue: api },
        { provide: CryService, useValue: cry },
      ],
    });
    return TestBed.inject(WorldService);
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    api = {
      generation: vi.fn().mockResolvedValue(generation()),
      pokemon: vi.fn().mockImplementation((q: string | number) => {
        if (q === 'pikachu' || q === '25') return Promise.resolve(pokemonDto(25, 'pikachu'));
        if (q === 'unknownmon') return Promise.resolve(pokemonDto(1500, 'unknownmon'));
        return Promise.reject(new Error('404'));
      }),
    };
    cry = { play: vi.fn() };
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts idle with nothing caught and zeroed region progress', () => {
    const svc = create();
    expect(svc.status()).toBe('idle');
    expect(svc.worldCaught()).toBe(0);
    expect(svc.regionProgress()).toHaveLength(REGIONS.length);
    expect(svc.regionProgress()[0]).toMatchObject({ caught: 0, total: 151, pct: 0 });
    expect(svc.regionCaughtCount()).toBe(0);
    expect(svc.regionCompletion()).toBe(0);
  });

  it('restores caught and shiny sets from the save', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: PokeApiClient, useValue: api },
        { provide: CryService, useValue: cry },
      ],
    });
    const save = TestBed.inject(SaveService);
    save.write('world:caught', [1, 4, 25]);
    save.write('world:shiny', [25]);
    const svc = TestBed.inject(WorldService);
    expect(svc.isCaught(4)).toBe(true);
    expect(svc.isCaught(5)).toBe(false);
    expect(svc.shinyCount()).toBe(1);
    expect(svc.worldCaught()).toBe(3);
  });

  it('loads a region: filters invalid dex ids, sorts and names the members', async () => {
    const svc = create();
    const pending = svc.select(KANTO);
    expect(svc.status()).toBe('loading');
    expect(svc.activeRegion()).toBe(KANTO);
    await pending;

    expect(api.generation).toHaveBeenCalledWith(1);
    expect(svc.status()).toBe('ready');
    expect(svc.members().map((m) => m.dex)).toEqual([1, 4, 25]);
    expect(svc.members().map((m) => m.name)).toEqual(['Bulbasaur', 'Charmander', 'Pikachu']);
    expect(svc.members()[2]!.sprite).toContain('/pokemon/25.png');
    expect(svc.count()).toBe(3);
  });

  it('does not reload an already ready region, but switches to another one', async () => {
    const svc = create();
    await svc.select(KANTO);
    await svc.select(KANTO);
    expect(api.generation).toHaveBeenCalledTimes(1);
    await svc.select(JOHTO);
    expect(api.generation).toHaveBeenCalledTimes(2);
    expect(svc.activeRegion()).toBe(JOHTO);
  });

  it('reports a load failure and can recover by going back', async () => {
    api.generation.mockRejectedValueOnce(new Error('offline'));
    const svc = create();
    await svc.select(KANTO);
    expect(svc.status()).toBe('error');
    expect(svc.error()).toContain('Could not reach the region');
    expect(svc.members()).toEqual([]);

    svc.back();
    expect(svc.status()).toBe('idle');
    expect(svc.activeRegion()).toBeNull();

    await svc.select(KANTO);
    expect(svc.status()).toBe('ready');
    expect(svc.error()).toBeNull();
  });

  it('locate() highlights a Pokémon and opens its debut region', async () => {
    const svc = create();
    await svc.locate('  Pikachu ');
    expect(api.pokemon).toHaveBeenCalledWith('pikachu');
    expect(svc.sighting()).toMatchObject({ dex: 25, name: 'Pikachu', region: KANTO });
    expect(svc.activeRegion()).toBe(KANTO);
    expect(svc.status()).toBe('ready');
    expect(svc.searchError()).toBeNull();
  });

  it('locate() ignores blank queries and clears previous results', async () => {
    const svc = create();
    await svc.locate('pikachu');
    await svc.locate('   ');
    expect(svc.sighting()).toBeNull();
    expect(api.pokemon).toHaveBeenCalledTimes(1);
  });

  it('locate() explains unknown names and out-of-range dex numbers', async () => {
    const svc = create();
    await svc.locate('missingno');
    expect(svc.searchError()).toBe('No Pokémon called “missingno” was found.');
    expect(svc.sighting()).toBeNull();

    await svc.locate('unknownmon');
    expect(svc.searchError()).toBe('Unknownmon roams beyond the charted regions.');
    expect(svc.activeRegion()).toBeNull();

    svc.clearSearch();
    expect(svc.searchError()).toBeNull();
  });

  describe('expedition', () => {
    it('roam() does nothing without a region', () => {
      const svc = create();
      svc.roam();
      expect(svc.encounter()).toBeNull();
      expect(cry.play).not.toHaveBeenCalled();
    });

    it('roam() rolls an encounter inside the region with its catch chance', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const svc = create();
      await svc.select(KANTO);
      svc.roam();
      const enc = svc.encounter()!;
      expect(enc.dex).toBeGreaterThanOrEqual(KANTO.dexStart);
      expect(enc.dex).toBeLessThanOrEqual(KANTO.dexEnd);
      expect(enc.shiny).toBe(false);
      expect(enc.caught).toBe(false);
      expect(svc.catchPct()).toBe(Math.round(Math.min(0.95, enc.catchRate) * 100));
      expect(svc.expeditionToast()).toBeNull();
      expect(cry.play).toHaveBeenCalledWith(enc.dex, 0.35);

      // The shown chance follows the selected ball — no re-roll needed.
      svc.setBall('ultra');
      expect(svc.ball()).toBe('ultra');
      expect(svc.catchPct()).toBe(Math.round(Math.min(0.95, enc.catchRate * 2) * 100));
    });

    it('a late throw result never brings back a cleared or replaced encounter', async () => {
      vi.useFakeTimers();
      const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const svc = create();
      await svc.select(KANTO);
      svc.roam();
      random.mockReturnValue(0); // the throw would succeed
      svc.throwBall();
      svc.back(); // leave mid-wobble
      vi.advanceTimersByTime(1000);
      expect(svc.encounter()).toBeNull();
      expect(svc.worldCaught()).toBe(0);
      expect(svc.throwing()).toBe(false);

      await svc.select(KANTO);
      random.mockReturnValue(0.5);
      svc.roam();
      const first = svc.encounter();
      random.mockReturnValue(0);
      svc.throwBall();
      random.mockReturnValue(0.5);
      svc.roam(); // roam on mid-wobble
      vi.advanceTimersByTime(1000);
      expect(svc.encounter()).not.toBe(first);
      expect(svc.encounter()!.caught).toBe(false);
      expect(svc.worldCaught()).toBe(0);
    });

    it('balls are limited: a throw uses one, an empty pouch refuses, catches earn more', async () => {
      vi.useFakeTimers();
      const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const svc = create();
      await svc.select(KANTO);
      expect(svc.ballsLeft('ultra')).toBe(1);
      svc.setBall('ultra');
      svc.roam();
      random.mockReturnValue(0.999); // miss, no flee
      svc.throwBall();
      vi.advanceTimersByTime(THROW_MS);
      expect(svc.ballsLeft('ultra')).toBe(0);

      svc.throwBall(); // none left
      expect(svc.throwing()).toBe(false);
      expect(svc.expeditionToast()).toContain('left');

      svc.setBall('poke');
      const poke = svc.ballsLeft('poke');
      random.mockReturnValue(0); // catch a new species
      svc.throwBall();
      vi.advanceTimersByTime(THROW_MS);
      expect(svc.encounter()!.caught).toBe(true);
      expect(svc.ballsLeft('poke')).toBe(poke); // one spent, one earned for a new species
    });

    it('registers catches in the shared collection and the diary', async () => {
      vi.useFakeTimers();
      const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const svc = create();
      await svc.select(KANTO);
      svc.roam();
      const dex = svc.encounter()!.dex;
      random.mockReturnValue(0.999); // miss, no flee
      svc.throwBall();
      vi.advanceTimersByTime(THROW_MS);
      expect(readJournal(appStore).days).toEqual([]);
      random.mockReturnValue(0);
      svc.throwBall();
      vi.advanceTimersByTime(THROW_MS);
      expect(TestBed.inject(CollectionService).isCaught(dex)).toBe(true);
      expect(readJournal(appStore).days).toMatchObject([{ c: 1 }]);
    });

    it('roam() announces a shiny with the shiny sprite', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0);
      const svc = create();
      await svc.select(KANTO);
      svc.roam();
      const enc = svc.encounter()!;
      expect(enc.shiny).toBe(true);
      expect(enc.sprite).toContain('/pokemon/shiny/');
      expect(svc.expeditionToast()).toContain('shiny');
    });

    it('a successful throw registers the Pokémon after the wobble and persists it', async () => {
      vi.useFakeTimers();
      const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const svc = create();
      await svc.select(KANTO);
      svc.roam();
      const enc = svc.encounter()!;
      random.mockReturnValue(0); // always succeeds

      svc.throwBall();
      expect(svc.throwing()).toBe(true);
      svc.throwBall(); // ignored while throwing
      vi.advanceTimersByTime(850);

      expect(svc.throwing()).toBe(false);
      expect(svc.isCaught(enc.dex)).toBe(true);
      expect(svc.encounter()!.caught).toBe(true);
      expect(svc.expeditionToast()).toContain('Gotcha!');
      expect(svc.worldCaught()).toBe(1);
      expect(svc.regionCaughtCount()).toBe(1);
      expect(svc.regionProgress()[0]!.caught).toBe(1);
      expect(cry.play).toHaveBeenLastCalledWith(enc.dex, 0.4);

      svc.throwBall(); // already caught: no-op
      expect(svc.throwing()).toBe(false);

      // A fresh service reads the persisted dex back.
      TestBed.resetTestingModule();
      const again = create();
      expect(again.isCaught(enc.dex)).toBe(true);
    });

    it('catching a shiny also fills the shiny collection', async () => {
      vi.useFakeTimers();
      vi.spyOn(Math, 'random').mockReturnValue(0); // shiny + success
      const svc = create();
      await svc.select(KANTO);
      svc.roam();
      const dex = svc.encounter()!.dex;
      svc.throwBall();
      vi.advanceTimersByTime(850);
      expect(svc.shinyCaught().has(dex)).toBe(true);
      expect(svc.shinyCount()).toBe(1);
      expect(svc.expeditionToast()).toContain('shiny');
      expect(svc.expeditionToast()).toContain('joined your dex');
    });

    it('a failed throw leaves the dex untouched', async () => {
      vi.useFakeTimers();
      const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const svc = create();
      await svc.select(KANTO);
      svc.roam();
      random.mockReturnValue(0.999);
      svc.throwBall();
      vi.advanceTimersByTime(850);
      expect(svc.worldCaught()).toBe(0);
      expect(svc.encounter()!.caught).toBe(false);
      expect(svc.expeditionToast()).toContain('broke free');
    });

    it('fleeEncounter() and back() clear the encounter', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const svc = create();
      await svc.select(KANTO);
      svc.roam();
      svc.fleeEncounter();
      expect(svc.encounter()).toBeNull();
      expect(svc.expeditionToast()).toBeNull();

      svc.roam();
      svc.back();
      expect(svc.encounter()).toBeNull();
      expect(svc.members()).toEqual([]);
    });
  });

  it('spends from the pouch another tab saved, not from a stale copy', () => {
    const svc = create();
    const save = TestBed.inject(SaveService);
    const day = save.read<{ day: string }>('world:balls', { day: '' }).day;
    save.write('world:balls', { poke: 3, great: 1, ultra: 0, day });
    window.dispatchEvent(new StorageEvent('storage', { key: 'pv:world:balls' }));
    expect(svc.pouch()).toMatchObject({ poke: 3, great: 1, ultra: 0 });

    save.write('world:balls', { poke: 2, great: 1, ultra: 0, day });
    svc.encounter.set({
      dex: 25,
      name: 'pikachu',
      displayName: 'Pikachu',
      level: 5,
      rarity: 'common',
      catchRate: 0.5,
      shiny: false,
      caught: false,
    } as never);
    vi.useFakeTimers();
    svc.throwBall();
    expect(save.read<{ poke: number }>('world:balls', { poke: -1 }).poke).toBe(1);
  });

  describe('stale responses', () => {
    const deferred = <T>() => {
      let resolve!: (v: T) => void;
      const promise = new Promise<T>((r) => (resolve = r));
      return { promise, resolve };
    };

    it('ignores a slow region that was left for another one', async () => {
      const slow = deferred<GenerationDto>();
      api.generation.mockReturnValueOnce(slow.promise);
      const svc = create();
      const first = svc.select(KANTO);
      await svc.select(JOHTO);
      const members = svc.members();
      slow.resolve({ ...generation(), pokemon_species: [species('mew', 151)] });
      await first;
      expect(svc.activeRegion()).toBe(JOHTO);
      expect(svc.members()).toBe(members);
    });

    it('stays on the map when Back was pressed while loading', async () => {
      const slow = deferred<GenerationDto>();
      api.generation.mockReturnValueOnce(slow.promise);
      const svc = create();
      const pending = svc.select(KANTO);
      svc.back();
      slow.resolve(generation());
      await pending;
      expect(svc.status()).toBe('idle');
      expect(svc.members()).toEqual([]);
    });

    it('drops a locate answer that arrives after Back', async () => {
      const slow = deferred<PokemonDto>();
      api.pokemon.mockReturnValueOnce(slow.promise);
      const svc = create();
      const pending = svc.locate('pikachu');
      svc.back();
      slow.resolve(pokemonDto(25, 'pikachu'));
      await pending;
      expect(svc.sighting()).toBeNull();
      expect(svc.activeRegion()).toBeNull();
    });
  });

  it('normalises a typed name or #number before asking the API', async () => {
    const svc = create();
    await svc.locate('#25');
    expect(api.pokemon).toHaveBeenLastCalledWith('25');
    await svc.locate('Mr. Mime');
    expect(api.pokemon).toHaveBeenLastCalledWith('mr-mime');
  });
});
