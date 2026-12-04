import { Injectable, computed, inject, signal } from '@angular/core';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { officialArtwork } from '../../core/api/pokeapi-endpoints';
import { titleCase } from '../../core/ui/format';
import { SaveService } from '../../core/storage/save.service';
import { asStringList } from '../../core/storage/guards';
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

export interface ContestResult {
  readonly category: ContestCategory;
  readonly rank: ContestRank;
  readonly ranking: ContestEntrant[];
  readonly playerRank: number;
  readonly won: boolean;
  readonly promoted: boolean;
}

const DEFAULT_DEX = 133; // Eevee — a contest darling.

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

  readonly status = signal<Status>('loading');
  readonly error = signal<string | null>(null);
  /** Rank per category (an old single rank is migrated to every category). */
  readonly ranks = signal<CategoryRanks>(
    parseCategoryRanks(
      this.save.read<unknown>(RANKS_KEY, null),
      this.save.read<unknown>('contest:rank', null),
    ),
  );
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
  readonly ribbons = signal<ReadonlySet<string>>(
    new Set(this.save.read<string[]>('contest:ribbons', [], asStringList)),
  );
  readonly appealMoves = APPEAL_MOVES;
  readonly totalRounds = PERFORMANCE_ROUNDS;

  private attempt = 0;
  private seed = '';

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
    const term = query.trim().toLowerCase();
    this.searchError.set(null);
    if (!term) return;
    try {
      await this.loadPerformer(term);
      this.toPrep();
    } catch {
      this.searchError.set(`No Pokémon called “${query.trim()}” could take the stage.`);
    }
  }

  /** Take the stage: start an interactive performance (the mixed berries are used up). */
  beginPerformance(): void {
    const performer = this.performer();
    if (!performer || !this.canEnter()) return;
    this.restockIfNewDay();
    this.setStock(consumeMix(this.berryStock(), this.mix()));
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
      this.rank(),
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
    const rank = this.rank();
    const category = this.category();
    const outcome = performanceRanking(state, performer?.name ?? 'You');
    const promoted = outcome.won && nextRank(rank) !== null;
    this.result.set({ category, rank, promoted, ...outcome });
    this.phase.set('result');

    if (outcome.won) {
      // Award this category's ribbon for this rank and (below Master) promote the category.
      const id = ribbonId(category, rank);
      if (!this.ribbons().has(id)) {
        const next = new Set(this.ribbons());
        next.add(id);
        this.ribbons.set(next);
        this.save.write('contest:ribbons', [...next]);
      }
      const up = nextRank(rank);
      if (up) {
        const ranks = { ...this.ranks(), [category]: up };
        this.ranks.set(ranks);
        this.save.write(RANKS_KEY, ranks);
      }
      // The prize basket: the berries used come back.
      this.setStock(rewardMix(this.berryStock(), this.mix()));
    }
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
    if (day !== dailyKey()) this.setStock(restockPantry(this.berryStock()));
  }

  private setStock(stock: BerryStock): void {
    this.berryStock.set(this.persistStock(stock));
  }

  private persistStock(stock: BerryStock): BerryStock {
    const stored: StoredPantry = { stock, day: dailyKey() };
    this.save.write(PANTRY_KEY, stored);
    return stock;
  }

  private toPrep(): void {
    this.phase.set('prep');
    this.performance.set(null);
    this.lastOutcome.set(null);
    this.result.set(null);
  }

  private async loadPerformer(idOrName: number | string): Promise<void> {
    const dto = await this.api.pokemon(idOrName);
    const art = dto.sprites.other?.['official-artwork']?.front_default;
    this.performer.set({
      dex: dto.id,
      name: titleCase(dto.name),
      sprite: art ?? officialArtwork(dto.id),
      types: (dto.types ?? []).map((t) => t.type.name),
    });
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
