import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { CacheService } from '../../core/cache/cache.service';
import { officialArtwork, POKEAPI_BASE } from '../../core/api/pokeapi-endpoints';
import type { PokemonDto, TypeDto, GenerationDto } from '../../core/dto/pokeapi.dto';
import { isPokemonId } from '../../core/utils/dex';
import { isPokemonType, type PokemonType } from '../../core/utils/type-chart';
import { quickStats, type StatKey } from '../../core/utils/stat-calculator';
import { BattlerFactory } from '../../core/battle/battler-factory';
import { mapLearnset } from '../../core/models/pokemon.model';
import {
  analyzeRatedTeam,
  rateTeam,
  teamCoverage,
  type RatedMember,
} from '../../game/team/team-rating';
import { writeShowdown } from '../../game/team/showdown-format';
import type { ImportNote, NoteKind } from '../../game/team/team-import';
import type { TeamSet } from '../../game/team/team-set';
import { TEAM_DATA_LOADER } from '../../core/api/team-data';
import { titleCase } from '../../core/ui/format';
import { natureByName } from '../../core/utils/natures';
import { sameSet } from '../../game/rpg/export';
import {
  MAX_MOVES,
  MAX_NICKNAME,
  MAX_TEAM,
  ROSTER_KEY,
  asStoredRoster,
  clampLevel,
  isNature,
  loadStoredRoster,
  type StoredMember,
} from './roster-storage';

export { MAX_MOVES, MAX_NICKNAME, MAX_TEAM, type StoredMember };
import { SaveService } from '../../core/storage/save.service';
import { asNullable } from '../../core/storage/guards';
import { PokedexService } from '../pokedex/pokedex.service';
import { normalizePokemonQuery, parseDexNumber } from '../../core/utils/search';
import { SpeciesNamesService } from '../../core/api/species-names';
import { I18nService } from '../../core/i18n/i18n.service';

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
  /** How the species learns each pool move (newest game, level-up preferred). */
  moveLearn: Readonly<Record<string, MoveLearn>>;
  moves: string[];
  level: number;
  natureName: string;
  artwork: string;
}

/** Learn method + level of a pool move, for sorting and labels in the move picker. */
export interface MoveLearn {
  readonly method: string;
  readonly level: number;
}

/** Type, category and numbers of a move (loaded lazily for the picker and the rating). */
export interface MoveSummary {
  readonly type: PokemonType;
  readonly damageClass: 'physical' | 'special' | 'status';
  readonly power: number | null;
  readonly accuracy: number | null;
  readonly pp: number | null;
}

/** Imported sets after a look at the Pokémon themselves. */
export interface CheckedSets {
  /** In the given order and number, with everything the Pokémon can have. */
  readonly sets: TeamSet[];
  readonly notes: ImportNote[];
  /** How many could not be loaded; those are unchanged. */
  readonly unchecked: number;
}

/** A copy of the roster to undo a destructive action. */
interface RosterSnapshot {
  readonly team: readonly TeamMember[];
  readonly pending: readonly StoredMember[];
  /** What the action left behind, to tell later additions apart. */
  readonly leftUids: ReadonlySet<string>;
  readonly leftPending: ReadonlySet<StoredMember>;
}

let uidCounter = 0;
const nextUid = () => `m${Date.now().toString(36)}-${uidCounter++}`;

@Injectable({ providedIn: 'root' })
export class TeamBuilderService {
  private readonly api = inject(PokeApiClient);
  private readonly cache = inject(CacheService);
  private readonly save = inject(SaveService);
  private readonly pokedex = inject(PokedexService);
  private readonly battlers = inject(BattlerFactory);
  private readonly names = inject(SpeciesNamesService);
  private readonly i18n = inject(I18nService);
  private readonly loadTeamData = inject(TEAM_DATA_LOADER);

  readonly team = signal<TeamMember[]>([]);
  /** Type, category and power of moves seen so far (chosen moves + what the picker shows). */
  readonly moveInfo = signal<ReadonlyMap<string, MoveSummary>>(new Map());
  private readonly moveInfoRequested = new Set<string>();
  /** The roster before the last destructive action (remove, clear, import). */
  private lastSnapshot: RosterSnapshot | null = null;
  readonly canUndo = signal(false);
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
  private adoptSeq = 0;
  /** Copies run one after the other, so none misses what the one before added. */
  private copying: Promise<unknown> = Promise.resolve();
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

  /**
   * The roster as the rating sees it: typing, the types of the chosen damaging moves (STAB
   * while they are unknown or none is chosen) and the ability.
   */
  readonly ratedTeam = computed<RatedMember[]>(() => this.team().map((m) => this.rated(m)));

  /** Defensive matchup summary across the whole roster (immunity abilities count). */
  readonly analysis = computed(() => analyzeRatedTeam(this.ratedTeam()));

  /** Offensive + defensive power rating for the current roster. */
  readonly rating = computed(() => rateTeam(this.ratedTeam()));

  /** Offensive coverage from the chosen moves — the same gap logic the rating uses. */
  readonly coverage = computed(() => teamCoverage(this.ratedTeam()));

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
    this.save.onExternalChange(ROSTER_KEY, () => void this.adoptExternal());
    // The rating needs the types of the chosen moves.
    effect(() => {
      const chosen = this.team().flatMap((m) => m.moves);
      void this.loadMoveInfo(chosen);
    });
  }

  /** A member as the rating sees it; asks for {@link moveInfo}, so call it in a reactive context. */
  rated(
    m: Pick<TeamMember, 'name' | 'moves' | 'ability'> & Pick<RatedMember, 'types'>,
  ): RatedMember {
    const info = this.moveInfo();
    const attackTypes = new Set<PokemonType>();
    for (const mv of m.moves) {
      const s = info.get(mv);
      if (s && s.damageClass !== 'status' && (s.power ?? 0) > 0) attackTypes.add(s.type);
    }
    return { name: m.name, types: m.types, attackTypes: [...attackTypes], ability: m.ability };
  }

  /** Add by name or dex number; resolves false when nothing joined the team. */
  async add(nameOrId: string): Promise<boolean> {
    // "#25" / "025" → the dex number; never send a '#' into the API path (it becomes a fragment).
    const num = parseDexNumber(nameOrId);
    const key = num !== null ? String(num) : normalizePokemonQuery(nameOrId);
    if (!key || this.full()) return false;
    // Busy from the first moment, also while the saved roster is still loading.
    this.adding.set(true);
    this.error.set(null);
    try {
      await this.ready;
      if (this.full()) return false;
      // A German name ("Glurak") only resolves once the name list has arrived.
      if (this.i18n.isGerman()) await this.names.load();
      const joining = await this.newMember(this.names.slugFor(nameOrId) ?? key);
      if (this.full()) return false;
      this.team.update((t) => [...t, joining]);
      return true;
    } catch {
      this.error.set(`Could not find "${nameOrId}". Try an exact name or dex number.`);
      return false;
    } finally {
      this.adding.set(false);
    }
  }

  /** Whether this set is in the roster already. */
  holds(copy: StoredMember): boolean {
    const pool = this.team().find((m) => m.id === copy.id)?.movePool;
    return this.stored().some((s) => sameSet(copy, s, pool));
  }

  /**
   * Add copies of members from elsewhere (the Adventure) into the free slots; nobody is removed or
   * replaced. Those that cannot be loaded now wait in {@link pending}.
   */
  addStored(
    list: readonly StoredMember[],
  ): Promise<{ added: number; waiting: number; duplicates: number; noRoom: number }> {
    const result = this.copying.then(async () => {
      await this.ready;
      const fresh = list.filter((copy) => !this.holds(copy));
      this.adding.set(true);
      try {
        const { loaded, failed } = await this.hydrateAll(fresh.slice(0, this.freeSlots()));
        // The roster may have grown while loading.
        const joined = loaded.slice(0, this.freeSlots());
        this.team.update((t) => [...t, ...joined]);
        const waiting = failed.slice(0, this.freeSlots());
        this.pending.update((p) => [...p, ...waiting]);
        return {
          added: joined.length,
          waiting: waiting.length,
          duplicates: list.length - fresh.length,
          noRoom: fresh.length - joined.length - waiting.length,
        };
      } finally {
        this.adding.set(false);
      }
    });
    this.copying = result.catch(() => undefined);
    return result;
  }

  /** Replace the whole roster; {@link undo} brings the old one back. */
  async replaceStored(list: readonly StoredMember[]): Promise<void> {
    await this.ready;
    if (!list.length) return;
    this.adding.set(true);
    this.error.set(null);
    try {
      const { loaded, failed } = await this.hydrateAll(list.slice(0, MAX_TEAM));
      this.destructive(() => {
        this.team.set(loaded);
        this.pending.set(failed);
      });
    } finally {
      this.adding.set(false);
    }
  }

  /**
   * Compare imported sets with what their Pokémon can learn and have, and name every difference:
   * the roster would otherwise drop those parts silently. Adds nothing to the team.
   */
  async checkSets(sets: readonly TeamSet[]): Promise<CheckedSets> {
    const notes: ImportNote[] = [];
    let unchecked = 0;
    const checked = await Promise.all(
      sets.map(async (set, member): Promise<{ set: TeamSet; notes: ImportNote[] }> => {
        const own: ImportNote[] = [];
        const note = (kind: NoteKind, slug = ''): void => {
          own.push({ kind, member, value: titleCase(slug) });
        };
        let dto: PokemonDto;
        try {
          dto = await this.api.pokemon(set.id);
        } catch {
          unchecked++;
          return { set, notes: own };
        }
        const { movePool, abilities } = this.toMember(dto);
        const next = { ...set, moves: set.moves.filter((mv) => movePool.includes(mv)) };
        if (!movePool.length) note('no-move-data');
        else {
          for (const mv of set.moves) if (!movePool.includes(mv)) note('cannot-learn', mv);
          if (!next.moves.length) {
            note('no-moves');
            next.moves = (await this.defaultMoves(dto)).filter((mv) => movePool.includes(mv));
          }
        }
        if (set.ability && !abilities.includes(set.ability)) {
          note('cannot-have', set.ability);
          next.ability = '';
        }
        return { set: next, notes: own };
      }),
    );
    for (const c of checked) notes.push(...c.notes);
    return { sets: checked.map((c) => c.set), notes, unchecked };
  }

  /**
   * Replace the member `replaceUid` (or append with null) by `slug` with its default set, keeping
   * the level; {@link undo} reverts it. False when nothing changed.
   */
  async swap(replaceUid: string | null, slug: string): Promise<boolean> {
    await this.ready;
    const possible = (): boolean =>
      replaceUid === null ? !this.full() : this.team().some((m) => m.uid === replaceUid);
    if (!possible()) return false;
    this.adding.set(true);
    try {
      const joining = await this.newMember(slug);
      // The roster may have changed while loading, also from another tab.
      if (!possible()) return false;
      this.destructive(() =>
        this.team.update((t) =>
          replaceUid === null
            ? [...t, joining]
            : t.map((m) => (m.uid === replaceUid ? { ...joining, level: m.level } : m)),
        ),
      );
      return true;
    } catch {
      return false;
    } finally {
      this.adding.set(false);
    }
  }

  /** A Pokémon with its standard set; rejects one the save could not hold (newer than the app). */
  private async newMember(slugOrId: string): Promise<TeamMember> {
    const dto = await this.api.pokemon(slugOrId);
    if (!isPokemonId(dto.id)) throw new Error(`unknown Pokémon #${dto.id}`);
    return this.toMember(dto, await this.defaultMoves(dto));
  }

  private freeSlots(): number {
    return Math.max(0, MAX_TEAM - this.team().length - this.pending().length);
  }

  /** Remove a member; {@link undo} brings it back. */
  remove(uid: string): void {
    if (!this.team().some((m) => m.uid === uid)) return;
    this.destructive(() => this.team.update((t) => t.filter((m) => m.uid !== uid)));
  }

  /** Move a member one slot up (-1) or down (+1) — the Arena fields the first members. */
  shift(uid: string, delta: -1 | 1): void {
    this.team.update((t) => {
      const i = t.findIndex((m) => m.uid === uid);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= t.length) return t;
      const next = [...t];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  }

  /**
   * Bring back the roster from before the last remove / clear / import, keeping members added
   * since. Returns false when there is nothing to undo, or when both together exceed the team
   * size — then nothing changes and {@link canUndo} stays true.
   */
  undo(): boolean {
    const snap = this.lastSnapshot;
    if (!snap) return false;
    const now = this.team();
    const nowPending = this.pending();
    const restored = snap.team.map((m) => now.find((c) => c.uid === m.uid) ?? m);
    // A surviving pending member that has loaded or been dropped meanwhile stays that way.
    const restoredPending = snap.pending.filter(
      (p) => !snap.leftPending.has(p) || nowPending.includes(p),
    );
    const added = now.filter((m) => !snap.leftUids.has(m.uid));
    const addedPending = nowPending.filter((p) => !snap.leftPending.has(p));
    const team = [...restored, ...added];
    const pending = [...restoredPending, ...addedPending];
    if (team.length + pending.length > MAX_TEAM) return false;
    this.forgetUndo();
    this.team.set(team);
    this.pending.set(pending);
    return true;
  }

  /** Run a destructive change and remember how to take it back. */
  private destructive(change: () => void): void {
    const team = this.team();
    const pending = this.pending();
    change();
    this.lastSnapshot = {
      team,
      pending,
      leftUids: new Set(this.team().map((m) => m.uid)),
      leftPending: new Set(this.pending()),
    };
    this.canUndo.set(true);
  }

  private forgetUndo(): void {
    this.lastSnapshot = null;
    this.canUndo.set(false);
  }

  /**
   * Load type / category / power of moves not seen yet (cached by the API client). Failures
   * are forgotten, so a later call retries them.
   */
  async loadMoveInfo(names: readonly string[]): Promise<void> {
    const missing = [...new Set(names)].filter((n) => !this.moveInfoRequested.has(n));
    if (!missing.length) return;
    for (const n of missing) this.moveInfoRequested.add(n);
    const loaded = await Promise.all(
      missing.map(async (name): Promise<[string, MoveSummary] | null> => {
        try {
          const dto = await this.api.move(name);
          const type = isPokemonType(dto.type.name) ? dto.type.name : 'normal';
          const cls = dto.damage_class?.name;
          return [
            name,
            {
              type,
              damageClass: cls === 'physical' || cls === 'special' ? cls : 'status',
              power: dto.power,
              accuracy: dto.accuracy,
              pp: dto.pp,
            },
          ];
        } catch {
          this.moveInfoRequested.delete(name);
          return null;
        }
      }),
    );
    const hits = loaded.filter((x): x is [string, MoveSummary] => x !== null);
    if (!hits.length) return;
    this.moveInfo.update((map) => {
      const next = new Map(map);
      for (const [name, summary] of hits) next.set(name, summary);
      return next;
    });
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

  /** Empty the roster; {@link undo} brings it back. */
  async clear(): Promise<void> {
    await this.ready;
    const empty = () => {
      this.team.set([]);
      this.pending.set([]);
    };
    if (this.team().length || this.pending().length) this.destructive(empty);
    else empty();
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

  /** The roster as Pokémon Showdown team text; rejects when the name lists cannot be loaded. */
  async exportShowdown(): Promise<string> {
    return writeShowdown(this.stored(), await this.loadTeamData());
  }

  /* ------------------------------------------------------------- internals */

  private async restore(): Promise<void> {
    try {
      const stored = (await loadStoredRoster(this.save, this.cache)) ?? [];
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

  private persist(team: readonly TeamMember[], pending: readonly StoredMember[]): void {
    const next = [...team.map(toStored), ...pending];
    // Skip no-op writes (the restore itself, an adopted change from another tab).
    const current = this.save.read<StoredMember[] | null>(
      ROSTER_KEY,
      null,
      asNullable(asStoredRoster),
    );
    if (current && JSON.stringify(current) === JSON.stringify(next)) return;
    this.save.write(ROSTER_KEY, next);
  }

  /** Another tab changed the saved roster: load its version. */
  private async adoptExternal(): Promise<void> {
    if (!this.restored) return;
    // Changes can arrive faster than they load: only the latest one may be applied.
    const seq = ++this.adoptSeq;
    const stored = this.save.read<StoredMember[]>(ROSTER_KEY, [], asStoredRoster);
    if (JSON.stringify(stored) === JSON.stringify(this.stored())) return;
    const { loaded, failed } = await this.hydrateAll(stored);
    if (seq !== this.adoptSeq) return;
    // Undo would mix the other tab's roster with our older one.
    this.forgetUndo();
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

  /**
   * A sensible starting set: the battle engine's own pick (the strongest moves plus one
   * utility move), or the first level-up moves when move data cannot be loaded.
   */
  private async defaultMoves(dto: PokemonDto): Promise<string[]> {
    try {
      const picked = await this.battlers.defaultMoveNames(dto);
      if (picked.length) return picked.slice(0, MAX_MOVES);
    } catch {
      /* offline — fall back below */
    }
    return firstLevelUpMoves(dto);
  }

  private toMember(dto: PokemonDto, moves: readonly string[] = firstLevelUpMoves(dto)): TeamMember {
    const baseStats = {} as Record<StatKey, number>;
    for (const s of dto.stats) {
      baseStats[s.stat.name as StatKey] = s.base_stat;
    }
    // Sort a copy: the DTO is the cached response object.
    const types = [...dto.types]
      .sort((a, b) => a.slot - b.slot)
      .map((t) => t.type.name)
      .filter(isPokemonType);
    const abilities = [...new Set(dto.abilities.map((a) => a.ability.name))];
    const movePool = [...new Set(dto.moves.map((m) => m.move.name))].sort();
    const moveLearn: Record<string, MoveLearn> = {};
    for (const m of mapLearnset(dto)) {
      moveLearn[m.name] = { method: m.method, level: m.levelLearnedAt };
    }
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
      moveLearn,
      moves: moves.filter((mv) => movePool.includes(mv)).slice(0, MAX_MOVES),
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

/** The first level-up moves in PokéAPI order (offline fallback for the default set). */
function firstLevelUpMoves(dto: PokemonDto): string[] {
  return dto.moves
    .filter((m) => m.version_group_details.some((d) => d.move_learn_method.name === 'level-up'))
    .map((m) => m.move.name)
    .slice(0, MAX_MOVES);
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
