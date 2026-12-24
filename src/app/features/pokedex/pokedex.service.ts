import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { POKEAPI_BASE, idFromUrl, officialArtwork } from '../../core/api/pokeapi-endpoints';
import { SaveService } from '../../core/storage/save.service';
import { asBoolean, asIdList } from '../../core/storage/guards';
import type { NamedApiResourceList } from '../../core/dto/pokeapi.dto';
import type { PokedexEntry } from '../../core/models/pokemon.model';
import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import { CollectionService } from '../../core/collection/collection.service';
import { SpeciesNamesService } from '../../core/api/species-names';
import { DEX_INDEX_LOADER } from '../../core/api/dex-index';
import { I18nService } from '../../core/i18n/i18n.service';
import { titleCase } from '../../core/ui/format';
import { GENERATION_COUNT, generationOfDexId } from '../../core/utils/dex';
import { SPECIES_KEY, STAR_COUNT, starCounts } from '../../game/progress/species';
import { readSpecies } from '../../game/progress/store';
import {
  applyDexFilters,
  asSort,
  asView,
  sortDex,
  type DexSort,
  type DexView,
  type TypeMode,
} from './pokedex-filter';

const PAGE_SIZE = 48;
const GENERATIONS = Array.from({ length: GENERATION_COUNT }, (_, i) => i + 1);
const COMPARE_MAX = 4;
const SPECIES_COUNT_URL = `${POKEAPI_BASE}/pokemon-species?limit=1`;
const SPECIES_COUNT_TTL_MS = 24 * 60 * 60 * 1000;

function toEntry(id: number, name: string, types: PokemonType[]): PokedexEntry {
  // The debut generation follows from the dex number — no generation requests.
  return { id, name, artwork: officialArtwork(id), types, gen: generationOfDexId(id) };
}

/**
 * Pokédex state container. Loads the precomputed id+name+type index once (one same-origin file;
 * the debut generation follows from the dex number). If that file is missing or broken, the
 * species list comes from PokéAPI and is enriched with types (one batch of cached calls). Then it
 * runs all search, multi-type/generation filtering, sorting and
 * favourites **client-side** over the in-memory index. Artwork is derived from the id, so
 * the grid needs no per-card fetches. Filter state is set idempotently from the URL (the
 * page's source of truth), so Back and deep links restore exactly what they show.
 */
@Injectable({ providedIn: 'root' })
export class PokedexService {
  private readonly api = inject(PokeApiClient);
  private readonly save = inject(SaveService);
  private readonly collection = inject(CollectionService);
  private readonly species = inject(SpeciesNamesService);
  private readonly i18n = inject(I18nService);
  private readonly loadDexIndex = inject(DEX_INDEX_LOADER);

  private readonly index = signal<PokedexEntry[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly enriched = signal(false);
  /** The type enrichment failed (offline / PokéAPI error); {@link retryEnrichment} tries again. */
  readonly enrichError = signal(false);
  private enriching = false;

  /* ----- view state ----- */
  readonly query = signal('');
  readonly typeFilters = signal<ReadonlySet<PokemonType>>(new Set());
  readonly typeMode = signal<TypeMode>('or');
  readonly generationFilter = signal<number | null>(null);
  readonly sort = signal<DexSort>(asSort(this.save.read('pokedex:sort', 'id')));
  readonly view = signal<DexView>(asView(this.save.read('pokedex:view', 'gallery')));
  readonly shiny = signal<boolean>(this.save.read('pokedex:shiny', false, asBoolean));
  readonly favOnly = signal(false);
  readonly favorites = signal<ReadonlySet<number>>(new Set(this.readIds('pokedex:favorites')));
  /** The living dex — the one shared collection signal every mode registers its catches in. */
  readonly caught = this.collection.caught;
  readonly unfinishedOnly = signal(false);
  private readonly speciesLog = signal(readSpecies(this.save));
  /** Research stars of every species at once, so that no card reads the storage itself. */
  private readonly stars = computed(() => starCounts(this.speciesLog(), this.caught()));
  readonly researchedCount = computed(
    () => [...this.stars().values()].filter((n) => n === STAR_COUNT).length,
  );
  private readonly shuffleSeed = signal(0);
  private readonly visibleCount = signal(PAGE_SIZE);

  /** Up to {@link COMPARE_MAX} entries selected for side-by-side comparison. */
  readonly compare = signal<ReadonlySet<number>>(new Set());
  readonly compareIds = computed(() => [...this.compare()]);
  readonly canCompare = computed(() => this.compare().size >= 2);

  /** Entries matching every active filter, then sorted. */
  readonly filtered = computed<PokedexEntry[]>(() => {
    const german = this.i18n.isGerman();
    // Read only when a filter or the sort asks, so new stars do not rebuild other lists.
    const stars = (id: number) => this.starsOf(id);
    const list = applyDexFilters(this.index(), {
      query: this.query(),
      types: [...this.typeFilters()],
      typeMode: this.typeMode(),
      gen: this.generationFilter(),
      favOnly: this.favOnly(),
      favorites: this.favorites(),
      unfinishedOnly: this.unfinishedOnly(),
      stars,
      aliases: (id) => this.species.searchKeys(id),
      typeLabel: (type) => this.i18n.t(titleCase(type)),
    });
    // "Name A–Z" sorts what the trainer reads: German names with German collation.
    return sortDex(
      list,
      this.sort(),
      this.favorites(),
      this.shuffleSeed(),
      german ? (e) => this.species.name(e.name) : undefined,
      german ? 'de' : undefined,
      stars,
    );
  });

  readonly visible = computed(() => this.filtered().slice(0, this.visibleCount()));
  readonly total = computed(() => this.filtered().length);
  readonly count = computed(() => this.index().length);

  constructor() {
    this.save.onExternalChange('pokedex:favorites', () =>
      this.favorites.set(new Set(this.readIds('pokedex:favorites'))),
    );
    this.save.onExternalChange(SPECIES_KEY, () => this.speciesLog.set(readSpecies(this.save)));
    // Back online: finish a type enrichment that failed while offline.
    if (typeof window !== 'undefined') {
      const online = () => {
        if (this.enrichError()) void this.retryEnrichment();
      };
      window.addEventListener('online', online);
      inject(DestroyRef).onDestroy(() => window.removeEventListener('online', online));
    }
  }

  private readIds(key: 'pokedex:favorites'): number[] {
    return this.save.read<number[]>(key, [], asIdList);
  }

  /** Re-read catches and research made elsewhere in this session (pages call it on open). */
  refreshCollection(): void {
    this.collection.refresh();
    this.speciesLog.set(readSpecies(this.save));
  }

  starsOf(id: number): number {
    return this.stars().get(id) ?? 0;
  }
  readonly hasMore = computed(() => this.visibleCount() < this.total());
  readonly activeFilterCount = computed(
    () =>
      this.typeFilters().size +
      (this.generationFilter() ? 1 : 0) +
      (this.favOnly() ? 1 : 0) +
      (this.unfinishedOnly() ? 1 : 0) +
      (this.query() ? 1 : 0),
  );

  /** All Pokémon names, for autocomplete/datalist consumers (e.g. Team Builder). */
  readonly names = computed(() => this.index().map((e) => e.name));
  /** The full enriched index (read-only) — used by the mini-game. */
  readonly entries = computed(() => this.index());

  readonly favCount = computed(() => this.favorites().size);
  readonly caughtCount = computed(() => {
    const ids = this.index();
    const set = this.caught();
    return ids.reduce((n, e) => n + (set.has(e.id) ? 1 : 0), 0);
  });

  /** Per-generation totals + caught/favourite counts for the progress HUD. */
  readonly genProgress = computed(() => {
    const idx = this.index();
    const caught = this.caught();
    const fav = this.favorites();
    return GENERATIONS.map((gen) => {
      const inGen = idx.filter((e) => e.gen === gen);
      return {
        gen,
        total: inGen.length,
        caught: inGen.reduce((n, e) => n + (caught.has(e.id) ? 1 : 0), 0),
        fav: inGen.reduce((n, e) => n + (fav.has(e.id) ? 1 : 0), 0),
      };
    });
  });

  /* ----------------------------------------------------------- loading */

  async ensureLoaded(): Promise<void> {
    if (this.index().length) {
      // Loaded, but the types never arrived (offline earlier): try again on the next visit.
      if (!this.enriched()) void this.enrichIndex();
      return;
    }
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      if (await this.loadStaticIndex()) return;
      this.index.set(await this.fetchEntries());
      void this.enrichIndex();
    } catch {
      this.error.set('Could not load the Pokédex. Check your connection and retry.');
    } finally {
      this.loading.set(false);
    }
  }

  /** The precomputed index, already typed. `false` when the file is missing or broken. */
  private async loadStaticIndex(): Promise<boolean> {
    try {
      const list = await this.loadDexIndex();
      this.index.set(list.map((e, i) => toEntry(i + 1, e.name, e.types)));
      this.enriched.set(true);
      void this.addNewSpecies(list.length);
      return true;
    } catch {
      return false;
    }
  }

  /** The species list from PokéAPI (names only, no types yet). */
  private async fetchEntries(): Promise<PokedexEntry[]> {
    const list = await this.api.get<NamedApiResourceList>(
      `${POKEAPI_BASE}/pokemon?limit=100000&offset=0`,
    );
    return list.results
      .map((r) => toEntry(idFromUrl(r.url), r.name, []))
      .filter((e) => e.id <= 10000)
      .sort((a, b) => a.id - b.id);
  }

  /**
   * The file is as old as the build: ask PokéAPI for its species count (cached for a day) and,
   * when it knows more, append the newcomers and fetch their types. Offline or failing, the
   * index stays as it is.
   */
  private async addNewSpecies(known: number): Promise<void> {
    try {
      const { count } = await this.api.get<NamedApiResourceList>(
        SPECIES_COUNT_URL,
        SPECIES_COUNT_TTL_MS,
      );
      if (!(count > known)) return;
      const added = (await this.fetchEntries()).filter((e) => e.id > known);
      if (!added.length) return;
      this.index.update((entries) => [...entries, ...added]);
      this.enriched.set(false);
      await this.enrichIndex();
    } catch {
      /* the next visit asks again */
    }
  }

  /** Fallback and newcomers only: stamp every entry with its `types` (18 cached type lists). */
  async enrichIndex(): Promise<void> {
    if (this.enriched() || this.enriching || !this.index().length) return;
    this.enriching = true;
    this.enrichError.set(false);
    try {
      const typeLists = await Promise.all(
        POKEMON_TYPES.map(
          async (t) => [t, (await this.api.type(t)).pokemon.map((p) => p.pokemon.name)] as const,
        ),
      );

      const nameToTypes = new Map<string, PokemonType[]>();
      for (const [type, names] of typeLists) {
        for (const name of names) {
          const arr = nameToTypes.get(name);
          if (arr) arr.push(type);
          else nameToTypes.set(name, [type]);
        }
      }

      this.index.update((entries) =>
        entries.map((e) => ({ ...e, types: nameToTypes.get(e.name) ?? e.types })),
      );
      this.enriched.set(true);
    } catch {
      // Non-fatal: the grid works without type badges; the page offers a retry.
      this.enrichError.set(true);
    } finally {
      this.enriching = false;
    }
  }

  /** Try the type enrichment again (button, or the browser coming back online). */
  retryEnrichment(): Promise<void> {
    return this.enrichIndex();
  }

  /* ----------------------------------------------------------- controls */

  /* Every setter is idempotent: setting the current value changes nothing (no paging reset),
     so restoring state from the URL can run as often as the URL changes. */

  setQuery(value: string): void {
    if (value === this.query()) return;
    this.query.set(value);
    this.resetPaging();
  }

  toggleType(type: PokemonType): void {
    const next = new Set(this.typeFilters());
    if (next.has(type)) next.delete(type);
    else next.add(type);
    this.setTypes(next);
  }

  /** Set the exact type filter (URL restore). */
  setTypes(types: Iterable<PokemonType>): void {
    const next = new Set(types);
    const cur = this.typeFilters();
    if (next.size === cur.size && [...next].every((t) => cur.has(t))) return;
    this.typeFilters.set(next);
    this.resetPaging();
  }

  setTypeMode(mode: TypeMode): void {
    if (mode === this.typeMode()) return;
    this.typeMode.set(mode);
    this.resetPaging();
  }

  setGeneration(gen: number | null): void {
    if (gen === this.generationFilter()) return;
    this.generationFilter.set(gen);
    this.resetPaging();
  }

  setSort(sort: DexSort): void {
    if (sort === 'random') this.shuffleSeed.update((s) => s + 1);
    else if (sort === this.sort()) return;
    this.sort.set(sort);
    this.save.write('pokedex:sort', sort);
    this.resetPaging();
  }

  reshuffle(): void {
    this.shuffleSeed.update((s) => s + 1);
    this.sort.set('random');
    this.resetPaging();
  }

  setView(view: DexView): void {
    if (view === this.view()) return;
    this.view.set(view);
    this.save.write('pokedex:view', view);
  }

  toggleShiny(): void {
    this.setShiny(!this.shiny());
  }

  setShiny(on: boolean): void {
    if (on === this.shiny()) return;
    this.shiny.set(on);
    this.save.write('pokedex:shiny', on);
  }

  toggleFavOnly(): void {
    this.setFavOnly(!this.favOnly());
  }

  setFavOnly(on: boolean): void {
    if (on === this.favOnly()) return;
    this.favOnly.set(on);
    this.resetPaging();
  }

  toggleUnfinishedOnly(): void {
    this.setUnfinishedOnly(!this.unfinishedOnly());
  }

  setUnfinishedOnly(on: boolean): void {
    if (on === this.unfinishedOnly()) return;
    this.unfinishedOnly.set(on);
    this.resetPaging();
  }

  toggleFavorite(id: number): void {
    const next = new Set(this.favorites());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.favorites.set(next);
    this.save.write('pokedex:favorites', [...next]);
  }

  isFavorite(id: number): boolean {
    return this.favorites().has(id);
  }

  isCaught(id: number): boolean {
    return this.caught().has(id);
  }

  toggleCompare(id: number): void {
    const next = new Set(this.compare());
    if (next.has(id)) next.delete(id);
    else if (next.size < COMPARE_MAX) next.add(id);
    this.compare.set(next);
  }

  clearCompare(): void {
    this.compare.set(new Set());
  }

  inCompare(id: number): boolean {
    return this.compare().has(id);
  }

  entryById(id: number): PokedexEntry | undefined {
    return this.index().find((e) => e.id === id);
  }

  loadMore(): void {
    this.visibleCount.update((c) => c + PAGE_SIZE);
  }

  clearFilters(): void {
    this.query.set('');
    this.typeFilters.set(new Set());
    this.generationFilter.set(null);
    this.favOnly.set(false);
    this.unfinishedOnly.set(false);
    this.resetPaging();
  }

  private resetPaging(): void {
    this.visibleCount.set(PAGE_SIZE);
  }
}
