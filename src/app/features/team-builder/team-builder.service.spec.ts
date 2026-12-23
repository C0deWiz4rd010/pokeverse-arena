import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { TEAM_DATA_LOADER } from '../../core/api/team-data';
import { shippedTeamData } from '../../core/api/team-data.testing';
import { CacheService } from '../../core/cache/cache.service';
import type { MoveDto, PokemonDto } from '../../core/dto/pokeapi.dto';
import { ToastService } from '../../core/ui/toast/toast.service';
import { readTeamText } from '../../game/team/team-import';
import type { TeamSet } from '../../game/team/team-set';
import { PokedexService } from '../pokedex/pokedex.service';
import { MAX_TEAM, TeamBuilderService } from './team-builder.service';

const res = (name: string) => ({ name, url: '' });

interface Spec {
  id: number;
  name: string;
  types: string[];
  abilities?: string[];
  moves?: { name: string; method: string }[];
  stats?: Partial<Record<string, number>>;
  artwork?: string | null;
}

function dto(s: Spec): PokemonDto {
  const stats = {
    hp: 50,
    attack: 50,
    defense: 50,
    'special-attack': 50,
    'special-defense': 50,
    speed: 50,
    ...s.stats,
  };
  return {
    id: s.id,
    name: s.name,
    height: 10,
    weight: 10,
    base_experience: 1,
    order: s.id,
    is_default: true,
    sprites: {
      front_default: null,
      front_shiny: null,
      back_default: null,
      back_shiny: null,
      other:
        s.artwork === null
          ? {}
          : { 'official-artwork': { front_default: s.artwork ?? 'custom.png', front_shiny: null } },
    },
    // intentionally out of slot order
    types: [...s.types].reverse().map((t, i) => ({ slot: s.types.length - i, type: res(t) })),
    abilities: (s.abilities ?? ['overgrow']).map((a, i) => ({
      slot: i + 1,
      is_hidden: false,
      ability: res(a),
    })),
    stats: Object.entries(stats).map(([k, v]) => ({ base_stat: v!, effort: 0, stat: res(k) })),
    moves: (s.moves ?? []).map((m) => ({
      move: res(m.name),
      version_group_details: [
        { level_learned_at: 1, move_learn_method: res(m.method), version_group: res('x') },
      ],
    })),
    species: { name: s.name, url: '' },
  };
}

const MONS: Record<string, Spec> = {
  bulbasaur: {
    id: 1,
    name: 'bulbasaur',
    types: ['grass', 'poison'],
    abilities: ['overgrow', 'chlorophyll', 'overgrow'],
    moves: [
      { name: 'tackle', method: 'level-up' },
      { name: 'growl', method: 'level-up' },
      { name: 'vine-whip', method: 'level-up' },
      { name: 'razor-leaf', method: 'level-up' },
      { name: 'solar-beam', method: 'level-up' },
      { name: 'swords-dance', method: 'machine' },
    ],
    stats: { speed: 45 },
  },
  charmander: { id: 4, name: 'charmander', types: ['fire'], artwork: null, stats: { speed: 65 } },
  squirtle: { id: 7, name: 'squirtle', types: ['water'], stats: { speed: 43 } },
  pikachu: { id: 25, name: 'pikachu', types: ['electric'], stats: { speed: 90 } },
  eevee: { id: 133, name: 'eevee', types: ['normal'] },
  mew: { id: 151, name: 'mew', types: ['psychic'] },
  chikorita: { id: 152, name: 'chikorita', types: ['grass'] },
};
const byId = (id: number | string) =>
  Object.values(MONS).find((m) => m.id === Number(id) || m.name === id);

const moveDto = (name: string, type: string, power: number | null, cls = 'physical'): MoveDto => ({
  id: 1,
  name,
  accuracy: 100,
  power,
  pp: 10,
  priority: 0,
  type: res(type),
  damage_class: res(cls),
  effect_chance: null,
  effect_entries: [],
  flavor_text_entries: [],
  meta: null,
});

/** Move data the API "knows" (bulbasaur's own moves stay unknown unless a test adds them). */
const MOVE_DATA: Record<string, MoveDto> = {
  earthquake: moveDto('earthquake', 'ground', 100),
  'ice-fang': moveDto('ice-fang', 'ice', 65),
  'swords-dance': moveDto('swords-dance', 'normal', null, 'status'),
};

interface Ctx {
  svc: TeamBuilderService;
  api: {
    pokemon: Mock<(k: number | string) => Promise<PokemonDto>>;
    get: ReturnType<typeof vi.fn>;
    move: Mock<(k: number | string) => Promise<MoveDto>>;
  };
  cache: {
    loadState: ReturnType<typeof vi.fn>;
    saveState: ReturnType<typeof vi.fn>;
    deleteState: ReturnType<typeof vi.fn>;
  };
  dex: { ensureLoaded: ReturnType<typeof vi.fn>; names: ReturnType<typeof vi.fn> };
  toast: ToastService;
}

const ROSTER_KEY = 'pv:team-builder:roster';
const savedRoster = (): { id: number }[] | null => {
  const raw = localStorage.getItem(ROSTER_KEY);
  return raw ? (JSON.parse(raw) as { data: { id: number }[] }).data : null;
};

/** `stored` is the pre-3.1 IndexedDB roster (migrated on first load). */
function setup(stored?: unknown): Ctx {
  const api = {
    pokemon: vi.fn((k: number | string) => {
      const m = byId(k);
      return m ? Promise.resolve(dto(m)) : Promise.reject(new Error('404'));
    }),
    get: vi.fn((url: string) => {
      if (url.includes('/type/fire'))
        return Promise.resolve({ pokemon: [{ slot: 1, pokemon: res('charmander') }] });
      if (url.includes('/type/grass'))
        return Promise.resolve({
          pokemon: [
            { slot: 1, pokemon: res('bulbasaur') },
            { slot: 1, pokemon: res('chikorita') },
          ],
        });
      if (url.includes('/generation/2'))
        return Promise.resolve({ pokemon_species: [res('chikorita')] });
      return Promise.resolve({ pokemon: [], pokemon_species: [] });
    }),
    move: vi.fn((k: number | string) => {
      const m = MOVE_DATA[String(k)];
      return m ? Promise.resolve(m) : Promise.reject(new Error('404'));
    }),
  };
  const cache = {
    loadState: vi.fn(() => Promise.resolve(stored)),
    saveState: vi.fn(() => Promise.resolve(true)),
    deleteState: vi.fn(() => Promise.resolve()),
  };
  const dex = {
    ensureLoaded: vi.fn(() => Promise.resolve()),
    names: vi.fn(() => Object.keys(MONS)),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: PokeApiClient, useValue: api },
      { provide: CacheService, useValue: cache },
      { provide: PokedexService, useValue: dex },
      { provide: TEAM_DATA_LOADER, useValue: () => Promise.resolve(shippedTeamData()) },
    ],
  });
  return {
    svc: TestBed.inject(TeamBuilderService),
    api,
    cache,
    dex,
    toast: TestBed.inject(ToastService),
  };
}

const set = (id: number, over: Partial<TeamSet> = {}): TeamSet => ({
  id,
  nickname: '',
  ability: '',
  moves: [],
  level: 50,
  natureName: 'Hardy',
  ...over,
});

/** Let the async restore and the persistence effect run. */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
  TestBed.tick();
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

describe('TeamBuilderService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });
  afterEach(() => vi.restoreAllMocks());

  describe('adding and editing', () => {
    it('adds a normalised member with sensible defaults', async () => {
      const { svc, api } = setup();
      await svc.add('  Bulbasaur ');
      expect(api.pokemon).toHaveBeenCalledWith('bulbasaur');
      const m = svc.team()[0]!;
      expect(m).toMatchObject({
        id: 1,
        name: 'bulbasaur',
        nickname: '',
        level: 50,
        natureName: 'Hardy',
        ability: 'overgrow',
        artwork: 'custom.png',
      });
      expect(m.types).toEqual(['grass', 'poison']);
      expect(m.abilities).toEqual(['overgrow', 'chlorophyll']);
      expect(m.moves).toEqual(['tackle', 'growl', 'vine-whip', 'razor-leaf']);
      expect(m.movePool).toEqual([...m.movePool].sort());
      expect(m.movePool).toContain('swords-dance');
      expect(m.baseStats.speed).toBe(45);
      expect(svc.adding()).toBe(false);
    });

    it('falls back to CDN artwork', async () => {
      const { svc } = setup();
      await svc.add('charmander');
      expect(svc.team()[0]!.artwork).toContain('/other/official-artwork/4.png');
    });

    it('ignores blank input and reports unknown Pokémon', async () => {
      const { svc, api } = setup();
      await svc.add('   ');
      expect(api.pokemon).not.toHaveBeenCalled();
      await svc.add('missingno');
      expect(svc.team()).toHaveLength(0);
      expect(svc.error()).toContain('missingno');
      await svc.add('pikachu');
      expect(svc.error()).toBeNull();
    });

    it('caps the roster at six', async () => {
      const { svc, api } = setup();
      for (const n of [
        'bulbasaur',
        'charmander',
        'squirtle',
        'pikachu',
        'eevee',
        'mew',
        'chikorita',
      ])
        await svc.add(n);
      expect(svc.team()).toHaveLength(MAX_TEAM);
      expect(svc.full()).toBe(true);
      expect(api.pokemon).toHaveBeenCalledTimes(6);
    });

    it('removes and clears members', async () => {
      const { svc } = setup();
      await svc.add('pikachu');
      await svc.add('eevee');
      const uid = svc.team()[0]!.uid;
      svc.remove(uid);
      expect(svc.team().map((m) => m.name)).toEqual(['eevee']);
      await svc.clear();
      expect(svc.team()).toEqual([]);
    });

    it('patches members, clamping and rounding the level', async () => {
      const { svc } = setup();
      await svc.add('pikachu');
      const uid = svc.team()[0]!.uid;
      svc.patch(uid, { nickname: 'Sparky', natureName: 'Jolly' });
      expect(svc.team()[0]).toMatchObject({ nickname: 'Sparky', natureName: 'Jolly' });
      svc.patch(uid, { level: 250 });
      expect(svc.team()[0]!.level).toBe(100);
      svc.patch(uid, { level: -4 });
      expect(svc.team()[0]!.level).toBe(1);
      svc.patch(uid, { level: 42.6 });
      expect(svc.team()[0]!.level).toBe(43);
      svc.patch(uid, { level: NaN });
      expect(svc.team()[0]!.level).toBe(50);
      svc.patch('nope', { nickname: 'x' });
      expect(svc.team()[0]!.nickname).toBe('Sparky');
    });

    it('toggles moves up to four', async () => {
      const { svc } = setup();
      await svc.add('bulbasaur');
      const uid = svc.team()[0]!.uid;
      expect(svc.team()[0]!.moves).toHaveLength(4);
      svc.toggleMove(uid, 'solar-beam'); // full: ignored
      expect(svc.team()[0]!.moves).not.toContain('solar-beam');
      svc.toggleMove(uid, 'growl'); // remove
      expect(svc.team()[0]!.moves).toEqual(['tackle', 'vine-whip', 'razor-leaf']);
      svc.toggleMove(uid, 'solar-beam');
      expect(svc.team()[0]!.moves).toContain('solar-beam');
      svc.toggleMove('other', 'tackle');
      expect(svc.team()[0]!.moves).toHaveLength(4);
    });

    it('computes member stats, analysis and rating from the roster', async () => {
      const { svc } = setup();
      await svc.add('pikachu');
      const m = svc.team()[0]!;
      expect(svc.memberStats().get(m.uid)!.speed).toBeGreaterThan(0);
      expect(svc.analysis().weaknesses['ground']).toBe(1);
      expect(svc.rating().score).toBeGreaterThan(0);
    });
  });

  describe('random generation', () => {
    it('adds one random match for the filters and reports an empty pool', async () => {
      const { svc } = setup();
      vi.spyOn(Math, 'random').mockReturnValue(0);
      svc.setFilterType('grass');
      svc.setFilterGen(2);
      await svc.addRandom();
      expect(svc.team().map((m) => m.name)).toEqual(['chikorita']);
      expect(svc.rolling()).toBe(false);

      await svc.addRandom(); // chikorita already taken -> nothing left
      expect(svc.error()).toContain('No Pokémon match');
      expect(svc.team()).toHaveLength(1);

      svc.clearFilters();
      expect(svc.filterType()).toBeNull();
      expect(svc.filterGen()).toBeNull();
    });

    it('caches type and generation lookups', async () => {
      const { svc, api } = setup();
      svc.setFilterType('fire');
      await svc.addRandom();
      svc.remove(svc.team()[0]!.uid);
      await svc.addRandom();
      const typeCalls = api.get.mock.calls.filter((c) => String(c[0]).includes('/type/fire'));
      expect(typeCalls).toHaveLength(1);
    });

    it('fills every remaining slot without duplicates', async () => {
      const { svc, dex } = setup();
      await svc.add('pikachu');
      await svc.fillRandom();
      expect(dex.ensureLoaded).toHaveBeenCalled();
      expect(svc.team()).toHaveLength(MAX_TEAM);
      expect(new Set(svc.team().map((m) => m.name)).size).toBe(MAX_TEAM);
      await svc.fillRandom(); // already full: no-op
      expect(svc.team()).toHaveLength(MAX_TEAM);
    });

    it('fill stops early when the filtered pool is smaller than the free slots', async () => {
      const { svc } = setup();
      svc.setFilterType('grass');
      await svc.fillRandom();
      expect(
        svc
          .team()
          .map((m) => m.name)
          .sort(),
      ).toEqual(['bulbasaur', 'chikorita']);
      svc.clearFilters();
      svc.setFilterType('fire');
      svc.setFilterGen(2);
      await svc.clear();
      await svc.fillRandom();
      expect(svc.error()).toContain('No Pokémon match');
    });
  });

  describe('import / export', () => {
    it('round-trips a configured team', async () => {
      const { svc } = setup();
      await svc.add('bulbasaur');
      const uid = svc.team()[0]!.uid;
      svc.patch(uid, {
        nickname: 'Bulby',
        level: 77,
        natureName: 'Modest',
        ability: 'chlorophyll',
      });
      svc.toggleMove(uid, 'tackle');
      const json = svc.exportJson();
      const parsed = JSON.parse(json) as { version: number; team: Record<string, unknown>[] };
      expect(parsed.version).toBe(1);
      expect(parsed.team[0]).toEqual({
        id: 1,
        nickname: 'Bulby',
        ability: 'chlorophyll',
        moves: ['growl', 'vine-whip', 'razor-leaf'],
        level: 77,
        natureName: 'Modest',
      });

      TestBed.resetTestingModule();
      const other = setup();
      await other.svc.replaceStored(JSON.parse(json).team);
      expect(other.svc.team()).toHaveLength(1);
      expect(other.svc.team()[0]).toMatchObject({
        name: 'bulbasaur',
        nickname: 'Bulby',
        level: 77,
        natureName: 'Modest',
        ability: 'chlorophyll',
        moves: ['growl', 'vine-whip', 'razor-leaf'],
      });
      expect(other.svc.adding()).toBe(false);
    });

    it('takes at most six members', async () => {
      const { svc, api } = setup();
      await svc.replaceStored(Array.from({ length: 9 }, () => set(25)));
      expect(svc.team()).toHaveLength(6);
      expect(api.pokemon).toHaveBeenCalledTimes(6);
    });

    it('exports Showdown text that reads back as the same team, waiting members included', async () => {
      const { svc, api } = setup();
      await svc.add('bulbasaur');
      svc.patch(svc.team()[0]!.uid, { nickname: 'Bulby', level: 42, natureName: 'Bold' });
      api.pokemon.mockRejectedValue(new Error('offline'));
      await svc.addStored([set(25, { nickname: 'Pika' })]);
      const text = await svc.exportShowdown();
      expect(text).toContain('Bulby (Bulbasaur)');
      expect(text).toContain('Level: 42');
      expect(text).toContain('Bold Nature');
      const back = readTeamText(text, shippedTeamData());
      expect(back.ok && back.team).toMatchObject([
        { id: 1, nickname: 'Bulby', moves: svc.team()[0]!.moves },
        { id: 25, nickname: 'Pika' },
      ]);
    });
  });

  describe('persistence', () => {
    const volt = {
      id: 25,
      nickname: 'Volt',
      ability: 'overgrow',
      moves: [],
      level: 12,
      natureName: 'Timid',
    };

    it('migrates the pre-3.1 IndexedDB roster into the versioned save once', async () => {
      const { svc, cache } = setup([volt]);
      await svc.ready;
      expect(cache.loadState).toHaveBeenCalledWith('team-builder:roster');
      expect(cache.deleteState).toHaveBeenCalledWith('team-builder:roster');
      expect(savedRoster()?.map((s) => s.id)).toEqual([25]);
      expect(svc.team()[0]).toMatchObject({ name: 'pikachu', nickname: 'Volt', level: 12 });
    });

    it('restores from the versioned save without touching IndexedDB', async () => {
      localStorage.setItem(ROSTER_KEY, JSON.stringify({ v: 1, data: [volt] }));
      const { svc, cache } = setup();
      await svc.ready;
      expect(cache.loadState).not.toHaveBeenCalled();
      expect(svc.team().map((m) => m.name)).toEqual(['pikachu']);
    });

    it('saves after the restore whenever the roster changes', async () => {
      const { svc } = setup();
      await svc.ready;
      await svc.add('eevee');
      await settle();
      expect(savedRoster()?.map((s) => s.id)).toEqual([133]);
    });

    it('never shrinks the saved roster when members fail to load (offline)', async () => {
      localStorage.setItem(
        ROSTER_KEY,
        JSON.stringify({ v: 1, data: [volt, { ...volt, id: 133, nickname: 'Fluff' }] }),
      );
      const { svc, api } = setup();
      api.pokemon.mockImplementation((k: number | string) =>
        Number(k) === 133 ? Promise.reject(new Error('offline')) : Promise.resolve(dto(byId(k)!)),
      );
      await svc.ready;
      await settle();
      expect(svc.team().map((m) => m.name)).toEqual(['pikachu']);
      expect(svc.pending().map((p) => p.id)).toEqual([133]);
      expect(savedRoster()?.map((s) => s.id)).toEqual([25, 133]);
      expect(svc.full()).toBe(false);

      // An edit keeps the pending member in the save.
      svc.patch(svc.team()[0]!.uid, { nickname: 'Zap' });
      await settle();
      expect(savedRoster()?.map((s) => s.id)).toEqual([25, 133]);

      // Once the API is back, retry loads it.
      api.pokemon.mockImplementation((k: number | string) => Promise.resolve(dto(byId(k)!)));
      await svc.retryPending();
      expect(svc.pending()).toEqual([]);
      expect(svc.team().map((m) => m.name)).toEqual(['pikachu', 'eevee']);
      expect(svc.team()[1]!.nickname).toBe('Fluff');
    });

    it('lets the trainer drop a member that cannot be loaded', async () => {
      localStorage.setItem(ROSTER_KEY, JSON.stringify({ v: 1, data: [volt] }));
      const { svc, api } = setup();
      api.pokemon.mockRejectedValue(new Error('offline'));
      await svc.ready;
      svc.removePending(0);
      await settle();
      expect(svc.pending()).toEqual([]);
      expect(savedRoster()).toEqual([]);
    });

    it('keeps a member added while the restore is still running', async () => {
      localStorage.setItem(ROSTER_KEY, JSON.stringify({ v: 1, data: [volt] }));
      const { svc, api } = setup();
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      api.pokemon.mockImplementation(async (k: number | string) => {
        if (Number(k) === 25) await gate; // the restore's fetch is slow
        return dto(byId(k)!);
      });
      const adding = svc.add('mew');
      release();
      await adding;
      await settle();
      expect(svc.team().map((m) => m.name)).toEqual(['pikachu', 'mew']);
      expect(savedRoster()?.map((s) => s.id)).toEqual([25, 151]);
    });

    it('ignores a damaged save instead of crashing', async () => {
      localStorage.setItem(ROSTER_KEY, JSON.stringify({ v: 1, data: 'garbage' }));
      const { svc } = setup();
      await svc.ready;
      expect(svc.team()).toEqual([]);
      expect(localStorage.getItem(`${ROSTER_KEY}:corrupt`)).not.toBeNull();
    });

    it('adopts a roster saved by another tab', async () => {
      const { svc } = setup();
      await svc.ready;
      localStorage.setItem(ROSTER_KEY, JSON.stringify({ v: 1, data: [volt] }));
      window.dispatchEvent(new StorageEvent('storage', { key: ROSTER_KEY }));
      await settle();
      expect(svc.team().map((m) => m.name)).toEqual(['pikachu']);
    });

    it('reports a failed save through the shared save toast', async () => {
      const { svc, toast } = setup();
      await svc.ready;
      const show = vi.spyOn(toast, 'show');
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota');
      });
      await svc.add('eevee');
      await settle();
      expect(show).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Progress could not be saved' }),
        expect.any(Number),
      );
    });
  });

  describe('moves and rating', () => {
    it("starts with the battle engine's move pick when move data is available", async () => {
      const { svc, api } = setup();
      const known: Record<string, MoveDto> = {
        tackle: moveDto('tackle', 'normal', 40),
        growl: moveDto('growl', 'normal', null, 'status'),
        'vine-whip': moveDto('vine-whip', 'grass', 45),
        'razor-leaf': moveDto('razor-leaf', 'grass', 55),
        'solar-beam': moveDto('solar-beam', 'grass', 120, 'special'),
      };
      api.move.mockImplementation((k) =>
        known[String(k)] ? Promise.resolve(known[String(k)]!) : Promise.reject(new Error('404')),
      );
      await svc.add('bulbasaur');
      const moves = svc.team()[0]!.moves;
      // The engine's pick (strong attacks), not simply the first four in DTO order.
      expect(moves).toContain('solar-beam');
      expect(moves).not.toEqual(['tackle', 'growl', 'vine-whip', 'razor-leaf']);
      expect(moves.length).toBeLessThanOrEqual(4);
    });

    it('records how each pool move is learned', async () => {
      const { svc } = setup();
      await svc.add('bulbasaur');
      expect(svc.team()[0]!.moveLearn['swords-dance']).toEqual({ method: 'machine', level: 1 });
      expect(svc.team()[0]!.moveLearn['tackle']?.method).toBe('level-up');
    });

    it('rates coverage with the chosen moves, not only STAB', async () => {
      const { svc } = setup();
      await svc.add('squirtle');
      await settle();
      expect(svc.coverage().gaps).toContain('electric');
      const uid = svc.team()[0]!.uid;
      for (const mv of [...svc.team()[0]!.moves]) svc.toggleMove(uid, mv);
      svc.team.update((t) => t.map((m) => ({ ...m, movePool: [...m.movePool, 'earthquake'] })));
      svc.toggleMove(uid, 'earthquake');
      await settle();
      expect(svc.moveInfo().get('earthquake')?.type).toBe('ground');
      expect(svc.coverage().gaps).not.toContain('electric');
      expect(svc.rating().coverageGaps).toEqual(svc.coverage().gaps);
    });

    it('loads move info once and retries failures later', async () => {
      const { svc, api } = setup();
      await svc.loadMoveInfo(['ice-fang', 'nope']);
      await svc.loadMoveInfo(['ice-fang', 'nope']);
      const calls = api.move.mock.calls.map((c) => c[0]);
      expect(calls.filter((c) => c === 'ice-fang')).toHaveLength(1);
      expect(calls.filter((c) => c === 'nope')).toHaveLength(2);
      expect(svc.moveInfo().get('ice-fang')).toMatchObject({ type: 'ice', power: 65 });
    });
  });

  describe('undo and order', () => {
    it('brings back a removed member and a cleared roster', async () => {
      const { svc } = setup();
      await svc.add('pikachu');
      await svc.add('eevee');
      svc.remove(svc.team()[0]!.uid);
      expect(svc.canUndo()).toBe(true);
      expect(svc.undo()).toBe(true);
      expect(svc.team().map((m) => m.name)).toEqual(['pikachu', 'eevee']);
      expect(svc.canUndo()).toBe(false);
      await svc.clear();
      expect(svc.team()).toEqual([]);
      svc.undo();
      expect(svc.team()).toHaveLength(2);
      expect(svc.undo()).toBe(false);
    });

    it('undoes replacing the roster', async () => {
      const { svc } = setup();
      await svc.add('mew');
      await svc.replaceStored([set(25)]);
      expect(svc.team().map((m) => m.name)).toEqual(['pikachu']);
      svc.undo();
      expect(svc.team().map((m) => m.name)).toEqual(['mew']);
    });

    it('moves members up and down', async () => {
      const { svc } = setup();
      await svc.add('pikachu');
      await svc.add('eevee');
      await svc.add('mew');
      svc.shift(svc.team()[2]!.uid, -1);
      expect(svc.team().map((m) => m.name)).toEqual(['pikachu', 'mew', 'eevee']);
      svc.shift(svc.team()[0]!.uid, -1); // already first: no-op
      expect(svc.team()[0]!.name).toBe('pikachu');
    });
  });

  describe('checking an imported team', () => {
    it('names what a Pokémon cannot learn or have, and fills in missing moves', async () => {
      const { svc } = setup();
      const { sets, notes, unchecked } = await svc.checkSets([
        set(1, { ability: 'blaze', moves: ['tackle', 'surf'] }),
        set(1, { ability: 'chlorophyll' }),
        set(25, { moves: ['thunderbolt'] }),
      ]);
      expect(unchecked).toBe(0);
      expect(sets[0]).toMatchObject({ ability: '', moves: ['tackle'] });
      expect(sets[1]!.ability).toBe('chlorophyll');
      expect(sets[1]!.moves).toHaveLength(4);
      // The roster keeps no move it cannot check, so the preview shows none either.
      expect(sets[2]!.moves).toEqual([]);
      expect(notes).toEqual([
        { kind: 'cannot-learn', member: 0, value: 'Surf' },
        { kind: 'cannot-have', member: 0, value: 'Blaze' },
        { kind: 'no-moves', member: 1, value: '' },
        { kind: 'no-move-data', member: 2, value: '' },
      ]);
      expect(svc.team()).toEqual([]);
    });

    it('leaves sets alone that cannot be loaded and counts them', async () => {
      const { svc, api } = setup();
      api.pokemon.mockRejectedValue(new Error('offline'));
      const given = [set(1, { moves: ['surf'] })];
      expect(await svc.checkSets(given)).toEqual({ sets: given, notes: [], unchecked: 1 });
    });

    it('keeps taken-over members that cannot be loaded as pending', async () => {
      const { svc, api } = setup();
      api.pokemon.mockRejectedValue(new Error('offline'));
      await svc.replaceStored([set(25)]);
      expect(svc.team()).toEqual([]);
      expect(svc.pending().map((p) => p.id)).toEqual([25]);
    });
  });

  it('reads invisible and too long nicknames of a save as plain short ones', async () => {
    localStorage.setItem(
      ROSTER_KEY,
      JSON.stringify({
        v: 1,
        data: [
          { id: 25, nickname: '\u202eevil\u200b\n' },
          { id: 133, nickname: 'x'.repeat(80) },
        ],
      }),
    );
    const { svc } = setup();
    await svc.ready;
    expect(svc.team().map((m) => m.nickname)).toEqual(['evil', 'x'.repeat(20)]);
  });

  describe('swap', () => {
    it('replaces one member in its place, keeps its level and can be undone', async () => {
      const { svc } = setup();
      await svc.add('pikachu');
      await svc.add('eevee');
      await svc.add('mew');
      const old = svc.team()[1]!;
      svc.patch(old.uid, { level: 33, nickname: 'Fluff' });
      expect(await svc.swap(old.uid, 'bulbasaur')).toBe(true);
      expect(svc.team().map((m) => m.name)).toEqual(['pikachu', 'bulbasaur', 'mew']);
      expect(svc.team()[1]).toMatchObject({ level: 33, nickname: '' });
      expect(svc.team()[1]!.moves).toHaveLength(4);
      expect(svc.undo()).toBe(true);
      expect(svc.team().map((m) => m.nickname || m.name)).toEqual(['pikachu', 'Fluff', 'mew']);
    });

    it('appends without a member to replace, and undo takes the newcomer out again', async () => {
      const { svc } = setup();
      await svc.add('pikachu');
      expect(await svc.swap(null, 'mew')).toBe(true);
      expect(svc.team().map((m) => m.name)).toEqual(['pikachu', 'mew']);
      expect(svc.undo()).toBe(true);
      expect(svc.team().map((m) => m.name)).toEqual(['pikachu']);
    });

    it('changes nothing when it cannot load, the team is full or the member is gone', async () => {
      const { svc } = setup();
      await svc.replaceStored(Array.from({ length: 6 }, () => set(25)));
      const before = svc.team();
      expect(await svc.swap(null, 'mew')).toBe(false);
      expect(await svc.swap('gone', 'mew')).toBe(false);
      expect(await svc.swap(before[0]!.uid, 'missingno')).toBe(false);
      expect(svc.team()).toBe(before);
      expect(svc.adding()).toBe(false);
    });
  });

  it('lets the latest external change win when an older one loads more slowly', async () => {
    const { svc, api } = setup();
    await svc.ready;
    let release = (): void => undefined;
    api.pokemon.mockImplementation((k: number | string) =>
      Number(k) === 25
        ? new Promise<PokemonDto>((resolve) => (release = () => resolve(dto(byId(k)!))))
        : Promise.resolve(dto(byId(k)!)),
    );
    const otherTab = (id: number): void => {
      const member = {
        id,
        nickname: '',
        ability: '',
        moves: [],
        level: 50,
        natureName: 'Timid',
      };
      localStorage.setItem(ROSTER_KEY, JSON.stringify({ v: 1, data: [member] }));
      window.dispatchEvent(new StorageEvent('storage', { key: ROSTER_KEY }));
    };
    otherTab(25);
    otherTab(133);
    await settle();
    release();
    await settle();
    expect(svc.team().map((m) => m.name)).toEqual(['eevee']);
    expect(savedRoster()?.map((s) => s.id)).toEqual([133]);
  });

  describe('undo after the team filled up again', () => {
    const six = ['bulbasaur', 'charmander', 'squirtle', 'pikachu', 'eevee', 'mew'];

    it('refuses instead of silently dropping a member', async () => {
      const { svc } = setup();
      await svc.add('pikachu');
      svc.remove(svc.team()[0]!.uid);
      for (const name of ['bulbasaur', 'charmander', 'squirtle', 'eevee', 'mew', 'chikorita']) {
        await svc.add(name);
      }
      const names = svc.team().map((m) => m.name);
      expect(svc.undo()).toBe(false);
      expect(svc.team().map((m) => m.name)).toEqual(names);
      expect(svc.canUndo()).toBe(true);

      svc.team.update((t) => t.slice(0, 5));
      expect(svc.undo()).toBe(true);
      expect(svc.team().map((m) => m.name)).toContain('pikachu');
      expect(svc.team()).toHaveLength(6);
    });

    it('keeps members added after a removal when there is room', async () => {
      const { svc } = setup();
      await svc.add(six[0]!);
      await svc.add(six[1]!);
      svc.remove(svc.team()[0]!.uid);
      await svc.add(six[2]!);
      expect(svc.undo()).toBe(true);
      expect(svc.team().map((m) => m.name)).toEqual(['bulbasaur', 'charmander', 'squirtle']);
    });
  });

  it('reports whether add worked', async () => {
    const { svc } = setup();
    expect(await svc.add('pikachu')).toBe(true);
    expect(await svc.add('missingno')).toBe(false);
  });

  describe('copies from the Adventure', () => {
    const copy = (id: number, level = 12) => ({
      id,
      nickname: '',
      ability: '',
      moves: [],
      level,
      natureName: '',
    });

    it('fills free slots only, never replacing anyone, and reports duplicates', async () => {
      const { svc } = setup();
      await svc.ready;
      await svc.add('mew');
      const first = await svc.addStored([
        copy(1),
        copy(4),
        copy(7),
        copy(25),
        copy(133),
        copy(152),
      ]);
      expect(first).toEqual({ added: 5, waiting: 0, duplicates: 0, noRoom: 1 });
      expect(svc.team().map((m) => m.id)).toEqual([151, 1, 4, 7, 25, 133]);
      const again = await svc.addStored([copy(1), copy(152)]);
      expect(again).toEqual({ added: 0, waiting: 0, duplicates: 1, noRoom: 1 });
    });

    it('adds nothing twice when asked twice at once', async () => {
      const { svc } = setup();
      const results = await Promise.all([svc.addStored([copy(25)]), svc.addStored([copy(25)])]);
      expect(results.map((r) => r.added)).toEqual([1, 0]);
      expect(svc.team()).toHaveLength(1);
    });

    it('keeps what cannot be loaded offline as pending', async () => {
      const { svc, api } = setup();
      await svc.ready;
      api.pokemon.mockRejectedValue(new Error('offline'));
      expect(await svc.addStored([copy(25)])).toMatchObject({ added: 0, waiting: 1 });
      expect(svc.pending()).toEqual([copy(25)]);
      await settle();
      expect(savedRoster()).toMatchObject([{ id: 25 }]);
    });
  });
});
