import { Injectable, computed, inject, signal } from '@angular/core';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { officialArtwork } from '../../core/api/pokeapi-endpoints';
import { titleCase } from '../../core/ui/format';
import { SpeciesNamesService } from '../../core/api/species-names';
import { I18nService } from '../../core/i18n/i18n.service';
import { recordProgress } from '../../core/progress/record';
import { SaveService } from '../../core/storage/save.service';
import { asStringList } from '../../core/storage/guards';
import { normalizePokemonQuery, parseDexNumber } from '../../core/utils/search';
import { dailyKey } from '../../game/daily/daily';
import {
  FLAVORS,
  MAX_MIX,
  consumeMix,
  mixConditions,
  nextRank,
  parseBerryStock,
  parseCategoryRanks,
  performerAffinity,
  rankInfo,
  restockPantry,
  rewardMix,
  ribbonId,
  ribbonsIn,
  stockOf,
  type Berry,
  type BerryStock,
  type CategoryRanks,
  type ContestCategory,
  type ContestEntrant,
  type ContestRank,
  type Flavor,
} from '../../game/contest/contest';
import {
  APPEAL_MOVES,
  PERFORMANCE_ROUNDS,
  appeal as appealRound,
  performanceRanking,
  startPerformance,
  wouldCombo,
  type PerformanceState,
  type RoundOutcome,
} from '../../game/contest/performance';

type Status = 'loading' | 'ready' | 'error';
/** Where the player is in the contest flow. */
export type ContestPhase = 'prep' | 'stage' | 'result';

/** The Pokémon currently on stage. */
export interface Performer {
  readonly dex: number;
  readonly slug: string;
  readonly name: string;
  readonly sprite: string;
  /** Its types — they decide which categories it shines in. */
  readonly types: readonly string[];
}

/** Stored pantry: berries in stock and the day of the last restock. */
interface StoredPantry {
  readonly stock: BerryStock;
  readonly day: string;
}

const PANTRY_KEY = 'contest:pantry';
const RANKS_KEY = 'contest:ranks';
const RIBBONS_KEY = 'contest:ribbons';

export interface ContestResult {
  readonly category: ContestCategory;
  readonly rank: ContestRank;
  readonly ranking: ContestEntrant[];
  readonly playerRank: number;
  readonly won: boolean;
  readonly promoted: boolean;
}

const DEFAULT_DEX = 133; // Eevee — a contest darling.

/** True when `rank` lies above `other` on the ladder. */
function isBeyond(rank: ContestRank, other: ContestRank): boolean {
  for (let r = nextRank(other); r; r = nextRank(r)) if (r === rank) return true;
  return false;
}

/**
 * Contest Hall state: a berry pantry (loaded from PokéAPI), the Poffin mix the
 * player assembles, the performer on stage, and the seeded contest outcome.
 *
 * Choices carry weight: berries are a limited stock (a performance spends the mixed ones,
 * a win pays them back, the pantry restocks once a day), the performer's types decide
 * which categories it shines in, and every category climbs its own rank ladder (5 × 4
 * ribbons, like the games).
 */
@Injectable({ providedIn: 'root' })
export class ContestService {
  private readonly api = inject(PokeApiClient);
  private readonly save = inject(SaveService);
  private readonly names = inject(SpeciesNamesService);
  private readonly i18n = inject(I18nService);

  /** Keys whose last write failed: memory is then ahead of storage. */
  private readonly unsaved = new Set<string>();

  readonly status = signal<Status>('loading');
  readonly error = signal<string | null>(null);
  /** Rank per category (an old single rank is migrated to every category). */
  readonly ranks = signal<CategoryRanks>(this.loadRanks());
  /** Berries in stock (by berry name). */
  readonly berryStock = signal<BerryStock>(this.loadStock());

  readonly pantry = signal<readonly Berry[]>([]);
  readonly mix = signal<readonly Berry[]>([]);
  readonly category = signal<ContestCategory>('cute');
  /** The rank of the selected category (each category climbs on its own). */
  readonly rank = computed<ContestRank>(() => this.ranks()[this.category()]);
  readonly rankLabel = computed(() => rankInfo(this.rank()).label);
  readonly performer = signal<Performer | null>(null);
  /** How well the performer suits each category (1 = neutral). */
  readonly affinity = computed(() => performerAffinity(this.performer()?.types ?? []));
  readonly result = signal<ContestResult | null>(null);
  readonly searchError = signal<string | null>(null);

  /* ----- interactive performance ----- */
  readonly phase = signal<ContestPhase>('prep');
  readonly performance = signal<PerformanceState | null>(null);
  readonly lastOutcome = signal<RoundOutcome | null>(null);
  readonly ribbons = signal<ReadonlySet<string>>(this.loadRibbons());
  readonly appealMoves = APPEAL_MOVES;
  readonly totalRounds = PERFORMANCE_ROUNDS;

  /** Only the latest performer lookup may put someone on stage. */
  private performerSeq = 0;
  private attempt = 0;
  private seed = '';
  /** The rank the running performance was entered at. */
  private stageRank: ContestRank | null = null;

  readonly conditions = computed(() => mixConditions(this.mix()));
  readonly mixFull = computed(() => this.mix().length >= MAX_MIX);
  readonly canEnter = computed(
    () =>
      this.mix().length > 0 &&
      this.performer() !== null &&
      this.mix().every((b) => this.stock(b) > 0),
  );

  /** Berries of a kind left in the pantry. */
  stock(berry: Berry): number {
    return stockOf(this.berryStock(), berry.name);
  }

  /** Ribbons won in a category (one per rank). */
  ribbonCount(category: ContestCategory): number {
    return ribbonsIn(this.ribbons(), category);
  }
  /** Hearts the player has racked up so far this performance. */
  readonly playerHearts = computed(() => this.performance()?.playerTotal ?? 0);
  readonly topRivalHearts = computed(() => {
    const p = this.performance();
    return p ? Math.max(0, ...p.rivals.map((r) => r.total)) : 0;
  });

  /** Whether appealing in a category right now would land a combo. */
  comboHint(category: ContestCategory): boolean {
    return wouldCombo(this.performance()?.lastCategory ?? null, category);
  }

  hasRibbon(category: ContestCategory): boolean {
    return this.ribbonCount(category) > 0;
  }

  constructor() {
    // Another tab performed: adopt its ranks, ribbons and pantry.
    this.save.onExternalChange(RANKS_KEY, () => this.ranks.set(this.loadRanks()));
    this.save.onExternalChange(RIBBONS_KEY, () => this.ribbons.set(this.loadRibbons()));
    this.save.onExternalChange(PANTRY_KEY, () => this.berryStock.set(this.loadStock()));
    void this.init();
  }

  private async init(): Promise<void> {
    this.status.set('loading');
    this.error.set(null);
    try {
      const [pantry] = await Promise.all([this.loadPantry(), this.loadPerformer(DEFAULT_DEX)]);
      this.pantry.set(pantry);
      this.status.set('ready');
    } catch {
      this.error.set('The contest pantry could not be stocked right now. Please retry.');
      this.status.set('error');
    }
  }

  retry(): void {
    void this.init();
  }

  /** Toggle a berry in the Poffin mix (capped at {@link MAX_MIX}). */
  toggleBerry(berry: Berry): void {
    const current = this.mix();
    const has = current.some((b) => b.name === berry.name);
    if (has) {
      this.mix.set(current.filter((b) => b.name !== berry.name));
    } else if (current.length < MAX_MIX && this.stock(berry) > 0) {
      this.mix.set([...current, berry]);
    }
    this.toPrep();
  }

  inMix(berry: Berry): boolean {
    return this.mix().some((b) => b.name === berry.name);
  }

  clearMix(): void {
    this.mix.set([]);
    this.toPrep();
  }

  setCategory(category: ContestCategory): void {
    this.category.set(category);
    this.toPrep();
  }

  /** Swap the performer by name or dex number. */
  async choosePerformer(query: string): Promise<void> {
    this.searchError.set(null);
    if (!query.trim()) return;
    // "#25" must not reach the API path, and "Mr. Mime" is "mr-mime" there.
    const num = parseDexNumber(query);
    // A German name ("Glurak") only resolves once the name list has arrived.
    if (this.i18n.isGerman() && !this.names.loaded()) await this.names.load();
    const term =
      num !== null ? String(num) : (this.names.slugFor(query) ?? normalizePokemonQuery(query));
    const seq = this.performerSeq + 1;
    try {
      if (!term) throw new Error('nothing to search for');
      if (await this.loadPerformer(term)) this.toPrep();
    } catch {
      if (term && seq !== this.performerSeq) return;
      this.searchError.set(`No Pokémon called “${query.trim()}” could take the stage.`);
    }
  }

  /** Take the stage: start an interactive performance (the mixed berries are used up). */
  beginPerformance(): void {
    const performer = this.performer();
    if (!performer || !this.canEnter()) return;
    // A lookup still running must not swap the performer mid-show.
    this.performerSeq += 1;
    this.restockIfNewDay();
    this.setStock(consumeMix(this.latestStock(), this.mix()));
    this.stageRank = this.rank();
    this.attempt += 1;
    this.seed = `${performer.name}-${this.category()}-${this.rank()}-${this.mix()
      .map((b) => b.name)
      .join(',')}-${this.attempt}`;
    this.performance.set(startPerformance(this.rank(), this.seed));
    this.lastOutcome.set(null);
    this.result.set(null);
    this.phase.set('stage');
  }

  /** Play one appeal move; finalises the contest after the last round. */
  appeal(category: ContestCategory): void {
    const state = this.performance();
    if (!state || state.finished) return;
    const next = appealRound(
      state,
      category,
      this.conditions(),
      this.category(),
      this.stageRank ?? this.rank(),
      this.seed,
      this.affinity(),
    );
    this.performance.set(next);
    this.lastOutcome.set(next.history[next.history.length - 1] ?? null);
    if (next.finished) this.finalise(next);
  }

  /** Return to the prep bench (keeps mix, performer and rank). */
  backToPrep(): void {
    this.toPrep();
  }

  private finalise(state: PerformanceState): void {
    const performer = this.performer();
    const rank = this.stageRank ?? this.rank();
    const category = this.category();
    const outcome = performanceRanking(state, performer?.name ?? 'You');
    const promoted = outcome.won && nextRank(rank) !== null;
    this.result.set({ category, rank, promoted, ...outcome });
    this.phase.set('result');
    recordProgress({ kind: 'activity', what: 'contest' });

    if (outcome.won) {
      // Award this category's ribbon for this rank and (below Master) promote the category.
      const id = ribbonId(category, rank);
      const ribbons = new Set(this.unsaved.has(RIBBONS_KEY) ? this.ribbons() : this.loadRibbons());
      const isNew = !ribbons.has(id);
      ribbons.add(id);
      this.ribbons.set(ribbons);
      if (isNew) this.persist(RIBBONS_KEY, [...ribbons]);
      const up = nextRank(rank);
      if (up) {
        const latest = this.unsaved.has(RANKS_KEY) ? this.ranks() : this.loadRanks();
        // Never demote a category another tab has already taken further.
        const ranks = isBeyond(latest[category], up) ? latest : { ...latest, [category]: up };
        this.ranks.set(ranks);
        this.persist(RANKS_KEY, ranks);
      }
      // The prize basket: the berries used come back.
      this.setStock(rewardMix(this.latestStock(), this.mix()));
    }
  }

  private loadRanks(): CategoryRanks {
    return parseCategoryRanks(
      this.save.read<unknown>(RANKS_KEY, null),
      this.save.read<unknown>('contest:rank', null),
    );
  }

  private loadRibbons(): ReadonlySet<string> {
    return new Set(this.save.read<string[]>(RIBBONS_KEY, [], asStringList));
  }

  /** The stock to build a change on: another tab may have used or won berries. */
  private latestStock(): BerryStock {
    return this.unsaved.has(PANTRY_KEY) ? this.berryStock() : this.loadStock();
  }

  private persist(key: string, value: unknown): void {
    if (this.save.write(key, value)) this.unsaved.delete(key);
    else this.unsaved.add(key);
  }

  private loadStock(): BerryStock {
    const raw = this.save.read<unknown>(PANTRY_KEY, null);
    const rec = raw && typeof raw === 'object' ? (raw as Partial<StoredPantry>) : null;
    const stock = parseBerryStock(rec?.stock);
    return rec?.day === dailyKey() ? stock : this.persistStock(restockPantry(stock));
  }

  /** The pantry restocks once per UTC day. */
  private restockIfNewDay(): void {
    const raw = this.save.read<unknown>(PANTRY_KEY, null);
    const day = raw && typeof raw === 'object' ? (raw as Partial<StoredPantry>).day : undefined;
    if (day !== dailyKey()) this.setStock(restockPantry(this.latestStock()));
  }

  private setStock(stock: BerryStock): void {
    this.berryStock.set(this.persistStock(stock));
  }

  private persistStock(stock: BerryStock): BerryStock {
    const stored: StoredPantry = { stock, day: dailyKey() };
    this.persist(PANTRY_KEY, stored);
    return stock;
  }

  private toPrep(): void {
    this.phase.set('prep');
    this.performance.set(null);
    this.lastOutcome.set(null);
    this.result.set(null);
  }

  /** Returns false when a newer lookup overtook this one. */
  private async loadPerformer(idOrName: number | string): Promise<boolean> {
    const seq = ++this.performerSeq;
    const dto = await this.api.pokemon(idOrName);
    if (seq !== this.performerSeq) return false;
    const art = dto.sprites.other?.['official-artwork']?.front_default;
    this.performer.set({
      dex: dto.id,
      slug: dto.name,
      name: titleCase(dto.name),
      sprite: art ?? officialArtwork(dto.id),
      types: (dto.types ?? []).map((t) => t.type.name),
    });
    return true;
  }

  /**
   * Reconstruct every berry's full flavour profile from the five berry-flavour
   * endpoints — five requests instead of one per berry.
   */
  private async loadPantry(): Promise<Berry[]> {
    const flavorDtos = await Promise.all(FLAVORS.map((f) => this.api.berryFlavor(f)));
    const byName = new Map<string, Record<Flavor, number>>();

    flavorDtos.forEach((dto, i) => {
      const flavor = FLAVORS[i]!;
      for (const entry of dto.berries) {
        if (entry.potency <= 0) continue;
        const name = entry.berry.name;
        const flavors = byName.get(name) ?? { spicy: 0, dry: 0, sweet: 0, bitter: 0, sour: 0 };
        flavors[flavor] = entry.potency;
        byName.set(name, flavors);
      }
    });

    return [...byName.entries()]
      .map<Berry>(([name, flavors]) => ({ name: titleCase(name), flavors }))
      .sort((a, b) => this.totalPotency(b) - this.totalPotency(a) || a.name.localeCompare(b.name));
  }

  private totalPotency(berry: Berry): number {
    return FLAVORS.reduce((sum, f) => sum + berry.flavors[f], 0);
  }
}
