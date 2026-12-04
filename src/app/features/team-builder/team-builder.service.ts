import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { CacheService } from '../../core/cache/cache.service';
import { officialArtwork, POKEAPI_BASE } from '../../core/api/pokeapi-endpoints';
import type { PokemonDto, TypeDto, GenerationDto } from '../../core/dto/pokeapi.dto';
import { isPokemonType, type PokemonType, analyzeTeamTypes } from '../../core/utils/type-chart';
import { quickStats, type StatKey } from '../../core/utils/stat-calculator';
import { NATURES, natureByName } from '../../core/utils/natures';
import { SaveService } from '../../core/storage/save.service';
import {
  asArrayOf,
  asFiniteNumber,
  asNullable,
  asString,
  isRecord,
  type Guard,
} from '../../core/storage/guards';
import { PokedexService } from '../pokedex/pokedex.service';
import { rateTeam } from '../../game/team/team-rating';

export const MAX_TEAM = 6;
export const MAX_MOVES = 4;
export const MAX_NICKNAME = 20;
/** Versioned save key (`pv:team-builder:roster`, so it is part of every backup). */
const SAVE_KEY = 'team-builder:roster';
/** Where versions before 3.1 kept the roster (IndexedDB `savegame` store); migrated once. */
const LEGACY_IDB_KEY = 'team-builder:roster';

const NATURE_NAMES: ReadonlySet<string> = new Set(NATURES.map((n) => n.name));
const isNature = (name: string): boolean => NATURE_NAMES.has(name);

/** Dex numbers plus the alternate-form range PokéAPI uses (10001+). */
function isPokemonId(id: number): boolean {
  return Number.isInteger(id) && ((id >= 1 && id <= 1025) || (id >= 10001 && id <= 10400));
}

/**
 * Shape guard for one stored member, used for the save *and* for imported files: the id must be
 * a real Pokémon id; every other field falls back to a safe default when it is missing or odd.
 */
const asStoredMember: Guard<StoredMember> = (v) => {
  if (!isRecord(v)) return undefined;
  const id = v['id'];
  if (typeof id !== 'number' || !isPokemonId(id)) return undefined;
  const nature = asString(20)(v['natureName']);
  const level = asFiniteNumber(v['level']);
  return {
    id,
    nickname: (asString(200)(v['nickname']) ?? '').slice(0, MAX_NICKNAME),
    ability: asString(60)(v['ability']) ?? '',
    moves: (asArrayOf(asString(60), MAX_MOVES * 4)(v['moves']) ?? []).slice(0, MAX_MOVES),
    level: level === undefined ? 50 : clampLevel(level),
    natureName: nature && isNature(nature) ? nature : '',
  };
};
const asStoredRoster = asArrayOf(asStoredMember, MAX_TEAM);

/** A configured roster slot. */
export interface TeamMember {
  uid: string;
  id: number;
  name: string;
  nickname: string;
  types: PokemonType[];
  baseStats: Record<StatKey, number>;
  abilities: string[];
  ability: string;
  movePool: string[];
  moves: string[];
  level: number;
  natureName: string;
  artwork: string;
}

/** Minimal serialisable shape for export / persistence. */
export interface StoredMember {
  id: number;
  nickname: string;
  ability: string;
  moves: string[];
  level: number;
  natureName: string;
}

let uidCounter = 0;
const nextUid = () => `m${Date.now().toString(36)}-${uidCounter++}`;

@Injectable({ providedIn: 'root' })
export class TeamBuilderService {
  private readonly api = inject(PokeApiClient);
  private readonly cache = inject(CacheService);
  private readonly save = inject(SaveService);
  private readonly pokedex = inject(PokedexService);

  readonly team = signal<TeamMember[]>([]);
  /**
   * Saved members that could not be loaded right now (offline, expired cache, PokéAPI error).
   * They are kept — and saved back unchanged — until they load or the trainer removes them;
   * a failed load must never shrink the roster.
   */
  readonly pending = signal<readonly StoredMember[]>([]);
  readonly adding = signal(false);
  readonly retrying = signal(false);
  readonly error = signal<string | null>(null);
  private restored = false;
  /** Resolves once the saved roster has been loaded; every mutation waits for it. */
  readonly ready: Promise<void>;

  /** Active discovery filters for the random/fill generator. */
  readonly filterType = signal<PokemonType | null>(null);
  readonly filterGen = signal<number | null>(null);
  readonly rolling = signal(false);

  private readonly typeNameCache = new Map<PokemonType, Set<string>>();
  private readonly genNameCache = new Map<number, Set<string>>();

  /** Pending members hold their slot, so a reload can never push the roster past six. */
  readonly full = computed(() => this.team().length + this.pending().length >= MAX_TEAM);

  /** Defensive matchup summary across the whole roster. */
  readonly analysis = computed(() =>
    analyzeTeamTypes(this.team().map((m) => ({ name: m.name, types: m.types }))),
  );

  /** Offensive + defensive power rating for the current roster. */
  readonly rating = computed(() =>
    rateTeam(this.team().map((m) => ({ name: m.name, types: m.types }))),
  );

  /** Live computed stats per member at its chosen level + nature. */
  readonly memberStats = computed(
    () =>
      new Map(
        this.team().map((m) => [
          m.uid,
          quickStats(m.baseStats, m.level, natureByName(m.natureName)),
        ]),
      ),
  );

  constructor() {
    this.ready = this.restore();
    // Persist whenever the roster changes — only after the restore, so a half-loaded state is
    // never written over the save.
    effect(() => {
      const team = this.team();
      const pending = this.pending();
      if (!this.restored) return;
      this.persist(team, pending);
    });
    // Another tab edited the roster: adopt it instead of overwriting it later.
    this.save.onExternalChange(SAVE_KEY, () => void this.adoptExternal());
  }

  async add(nameOrId: string): Promise<void> {
    const key = nameOrId.trim().toLowerCase();
    if (!key || this.full()) return;
    // Busy from the first moment, also while the saved roster is still loading.
    this.adding.set(true);
    this.error.set(null);
    try {
      await this.ready;
      if (this.full()) return;
      const dto = await this.api.pokemon(key);
      if (!this.full()) this.team.update((t) => [...t, this.toMember(dto)]);
    } catch {
      this.error.set(`Could not find "${nameOrId}". Try an exact name or dex number.`);
    } finally {
      this.adding.set(false);
    }
  }

  remove(uid: string): void {
    this.team.update((t) => t.filter((m) => m.uid !== uid));
  }

  /** Drop a saved member that could not be loaded. */
  removePending(index: number): void {
    this.pending.update((list) => list.filter((_, i) => i !== index));
  }

  /** Try to load the pending members again (e.g. once the connection is back). */
  async retryPending(): Promise<void> {
    await this.ready;
    const list = this.pending();
    if (!list.length || this.retrying()) return;
    this.retrying.set(true);
    try {
      const { loaded, failed } = await this.hydrateAll(list);
      this.team.update((t) => [...t, ...loaded]);
      this.pending.set(failed);
    } finally {
      this.retrying.set(false);
    }
  }

  async clear(): Promise<void> {
    await this.ready;
    this.team.set([]);
    this.pending.set([]);
  }

  /* ---------------------------------------------------- random / discovery */

  setFilterType(type: PokemonType | null): void {
    this.filterType.set(type);
  }

  setFilterGen(gen: number | null): void {
    this.filterGen.set(gen);
  }

  clearFilters(): void {
    this.filterType.set(null);
    this.filterGen.set(null);
  }

  /** Add one random Pokémon that matches the active filters. */
  async addRandom(): Promise<void> {
    if (this.full() || this.rolling()) return;
    this.rolling.set(true);
    this.error.set(null);
    try {
      const choices = await this.availableChoices();
      if (!choices.length) {
        this.error.set('No Pokémon match those filters. Try widening them.');
        return;
      }
      await this.add(pickRandom(choices));
    } finally {
      this.rolling.set(false);
    }
  }

  /** Fill every remaining slot with random filter-matching Pokémon. */
  async fillRandom(): Promise<void> {
    if (this.full() || this.rolling()) return;
    this.rolling.set(true);
    this.error.set(null);
    try {
      let choices = await this.availableChoices();
      if (!choices.length) {
        this.error.set('No Pokémon match those filters. Try widening them.');
        return;
      }
      while (!this.full() && choices.length) {
        const pick = pickRandom(choices);
        choices = choices.filter((n) => n !== pick);
        await this.add(pick);
      }
    } finally {
      this.rolling.set(false);
    }
  }

  /** Names matching the active filters that aren't already on the team. */
  private async availableChoices(): Promise<string[]> {
    await this.pokedex.ensureLoaded();
    let pool = this.pokedex.names();
    const type = this.filterType();
    if (type) {
      const set = await this.namesOfType(type);
      pool = pool.filter((n) => set.has(n));
    }
    const gen = this.filterGen();
    if (gen) {
      const set = await this.namesOfGen(gen);
      pool = pool.filter((n) => set.has(n));
    }
    const taken = new Set(this.team().map((m) => m.name));
    return pool.filter((n) => !taken.has(n));
  }

  private async namesOfType(type: PokemonType): Promise<Set<string>> {
    const cached = this.typeNameCache.get(type);
    if (cached) return cached;
    const dto = await this.api.get<TypeDto>(`${POKEAPI_BASE}/type/${type}`);
    const set = new Set(dto.pokemon.map((p) => p.pokemon.name));
    this.typeNameCache.set(type, set);
    return set;
  }

  private async namesOfGen(gen: number): Promise<Set<string>> {
    const cached = this.genNameCache.get(gen);
    if (cached) return cached;
    const dto = await this.api.get<GenerationDto>(`${POKEAPI_BASE}/generation/${gen}`);
    const set = new Set(dto.pokemon_species.map((s) => s.name));
    this.genNameCache.set(gen, set);
    return set;
  }

  patch(
    uid: string,
    change: Partial<Pick<TeamMember, 'nickname' | 'ability' | 'level' | 'natureName'>>,
  ): void {
    this.team.update((t) => t.map((m) => (m.uid === uid ? { ...m, ...this.sanitise(change) } : m)));
  }

  toggleMove(uid: string, move: string): void {
    this.team.update((t) =>
      t.map((m) => {
        if (m.uid !== uid) return m;
        if (m.moves.includes(move)) {
          return { ...m, moves: m.moves.filter((x) => x !== move) };
        }
        if (m.moves.length >= MAX_MOVES) return m;
        return { ...m, moves: [...m.moves, move] };
      }),
    );
  }

  /* --------------------------------------------------------- import/export */

  /** The roster as stored members — loaded ones first, then the ones still pending. */
  stored(): StoredMember[] {
    return [...this.team().map(toStored), ...this.pending()];
  }

  exportJson(): string {
    return JSON.stringify({ version: 1, team: this.stored() }, null, 2);
  }

  async importJson(json: string): Promise<void> {
    await this.ready;
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      this.error.set('That does not look like valid team JSON.');
      return;
    }
    const stored = (isRecord(parsed) && asStoredRoster(parsed['team'])) || [];
    if (!stored.length) {
      this.error.set('No team members found in that file.');
      return;
    }
    this.adding.set(true);
    this.error.set(null);
    try {
      const { loaded, failed } = await this.hydrateAll(stored);
      this.team.set(loaded);
      this.pending.set(failed);
    } finally {
      this.adding.set(false);
    }
  }

  /* ------------------------------------------------------------- internals */

  private async restore(): Promise<void> {
    try {
      const stored = (await this.loadStored()) ?? [];
      if (stored.length) {
        const { loaded, failed } = await this.hydrateAll(stored);
        // Keep anything added while the restore was running (a deep-linked "Add to team").
        this.team.update((added) =>
          [...loaded, ...added].slice(0, Math.max(0, MAX_TEAM - failed.length)),
        );
        this.pending.set(failed);
      }
    } finally {
      this.restored = true;
    }
  }

  /** The saved roster, migrating the pre-3.1 IndexedDB copy into the versioned save once. */
  private async loadStored(): Promise<StoredMember[] | null> {
    const saved = this.save.read<StoredMember[] | null>(SAVE_KEY, null, asNullable(asStoredRoster));
    if (saved) return saved;
    const legacy = asStoredRoster(await this.cache.loadState<unknown>(LEGACY_IDB_KEY));
    if (!legacy?.length) return null;
    if (this.save.write(SAVE_KEY, legacy)) await this.cache.deleteState(LEGACY_IDB_KEY);
    return legacy;
  }

  private persist(team: readonly TeamMember[], pending: readonly StoredMember[]): void {
    const next = [...team.map(toStored), ...pending];
    // Skip no-op writes (the restore itself, an adopted change from another tab).
    const current = this.save.read<StoredMember[] | null>(
      SAVE_KEY,
      null,
      asNullable(asStoredRoster),
    );
    if (current && JSON.stringify(current) === JSON.stringify(next)) return;
    this.save.write(SAVE_KEY, next);
  }

  /** Another tab changed the saved roster: load its version. */
  private async adoptExternal(): Promise<void> {
    if (!this.restored) return;
    const stored = this.save.read<StoredMember[]>(SAVE_KEY, [], asStoredRoster);
    if (JSON.stringify(stored) === JSON.stringify(this.stored())) return;
    const { loaded, failed } = await this.hydrateAll(stored);
    this.team.set(loaded);
    this.pending.set(failed);
  }

  private async hydrateAll(
    stored: readonly StoredMember[],
  ): Promise<{ loaded: TeamMember[]; failed: StoredMember[] }> {
    const results = await Promise.all(stored.map((s) => this.hydrate(s)));
    const loaded: TeamMember[] = [];
    const failed: StoredMember[] = [];
    results.forEach((m, i) => (m ? loaded.push(m) : failed.push(stored[i]!)));
    return { loaded, failed };
  }

  private async hydrate(stored: StoredMember): Promise<TeamMember | null> {
    try {
      const dto = await this.api.pokemon(stored.id);
      const member = this.toMember(dto);
      return {
        ...member,
        nickname: stored.nickname.slice(0, MAX_NICKNAME),
        level: clampLevel(stored.level),
        natureName: isNature(stored.natureName) ? stored.natureName : member.natureName,
        ability: member.abilities.includes(stored.ability) ? stored.ability : member.ability,
        moves: stored.moves.filter((m) => member.movePool.includes(m)).slice(0, MAX_MOVES),
      };
    } catch {
      return null;
    }
  }

  private toMember(dto: PokemonDto): TeamMember {
    const baseStats = {} as Record<StatKey, number>;
    for (const s of dto.stats) {
      baseStats[s.stat.name as StatKey] = s.base_stat;
    }
    const types = dto.types
      .sort((a, b) => a.slot - b.slot)
      .map((t) => t.type.name)
      .filter(isPokemonType);
    const abilities = [...new Set(dto.abilities.map((a) => a.ability.name))];
    const movePool = [...new Set(dto.moves.map((m) => m.move.name))].sort();
    const levelUp = dto.moves
      .filter((m) => m.version_group_details.some((d) => d.move_learn_method.name === 'level-up'))
      .map((m) => m.move.name)
      .slice(0, MAX_MOVES);
    return {
      uid: nextUid(),
      id: dto.id,
      name: dto.name,
      nickname: '',
      types,
      baseStats,
      abilities,
      ability: abilities[0] ?? '',
      movePool,
      moves: levelUp,
      level: 50,
      natureName: 'Hardy',
      artwork: dto.sprites.other?.['official-artwork']?.front_default ?? officialArtwork(dto.id),
    };
  }

  private sanitise(
    change: Partial<Pick<TeamMember, 'nickname' | 'ability' | 'level' | 'natureName'>>,
  ): Partial<TeamMember> {
    const out: Partial<TeamMember> = { ...change };
    if (change.level !== undefined) out.level = clampLevel(change.level);
    if (change.nickname !== undefined) out.nickname = change.nickname.slice(0, MAX_NICKNAME);
    return out;
  }
}

function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 50;
  return Math.min(100, Math.max(1, Math.round(level)));
}

function toStored(m: TeamMember): StoredMember {
  return {
    id: m.id,
    nickname: m.nickname,
    ability: m.ability,
    moves: m.moves,
    level: m.level,
    natureName: m.natureName,
  };
}

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}
