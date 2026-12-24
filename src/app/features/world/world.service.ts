import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { SPRITE_BASE, idFromUrl } from '../../core/api/pokeapi-endpoints';
import { titleCase } from '../../core/ui/format';
import { SpeciesNamesService } from '../../core/api/species-names';
import { I18nService } from '../../core/i18n/i18n.service';
import { SaveService } from '../../core/storage/save.service';
import { CryService } from '../../core/audio/cry.service';
import { CollectionService } from '../../core/collection/collection.service';
import { recordProgress } from '../../core/progress/record';
import { normalizePokemonQuery, parseDexNumber } from '../../core/utils/search';
import { dailyKey } from '../../game/daily/daily';
import { REGIONS, regionDexCount, regionForDex, type Region } from '../../game/world/regions';
import {
  BALLS,
  STARTER_POUCH,
  addBalls,
  attemptCatch,
  catchBounty,
  catchChance,
  dailyRestock,
  fleesAfterMiss,
  parsePouch,
  regionCaught,
  regionCompletion,
  rollEncounter,
  spendBall,
  type BallId,
  type BallPouch,
  type WildEncounter,
} from '../../game/world/encounters';

/** A wild encounter enriched with its display name + sprite. */
export interface ActiveEncounter extends WildEncounter {
  /** PokéAPI slug ('' when the region list does not know the number). */
  readonly slug: string;
  readonly displayName: string;
  readonly sprite: string;
  readonly shiny: boolean;
  caught: boolean;
}

/** Storage key of the ball pouch (`day` = the last daily restock). */
const POUCH_KEY = 'world:balls';
/** Wobble time before a throw resolves. */
export const THROW_MS = 850;

interface StoredPouch extends BallPouch {
  readonly day: string;
}

/** Odds that a wild encounter is shiny (1 in N). */
const SHINY_ODDS = 40;

/** Pixel front sprite, shiny palette. */
function shinySpriteFor(dex: number): string {
  return `${SPRITE_BASE}/pokemon/shiny/${dex}.png`;
}

type Status = 'idle' | 'loading' | 'ready' | 'error';

/** A single Pokémon that debuted in the selected region. */
export interface RegionMember {
  readonly dex: number;
  readonly slug: string;
  readonly name: string;
  readonly sprite: string;
}

/** The outcome of a "where does it live?" lookup. */
export interface Sighting {
  readonly dex: number;
  readonly slug: string;
  readonly name: string;
  readonly region: Region;
}

const SPECIES_MAX = 1025;

/** Pixel front sprite — light enough to render a whole region as a grid. */
function spriteFor(dex: number): string {
  return `${SPRITE_BASE}/pokemon/${dex}.png`;
}

/**
 * World Explorer state. Pick a region to roam the Pokémon that first appeared
 * there, or search a Pokémon by name/number to reveal the region it calls home.
 *
 * The expedition's catches go into the shared living dex ({@link CollectionService}).
 * Balls are a limited pouch (restocked once a day, earned by catching), the shown catch
 * chance always follows the selected ball, and a throw that is still wobbling is cancelled
 * when the player roams on, leaves or switches regions.
 */
@Injectable({ providedIn: 'root' })
export class WorldService {
  private readonly api = inject(PokeApiClient);
  private readonly save = inject(SaveService);
  private readonly cry = inject(CryService);
  private readonly collection = inject(CollectionService);
  private readonly names = inject(SpeciesNamesService);
  private readonly i18n = inject(I18nService);

  readonly regions = REGIONS;
  readonly balls = BALLS;

  readonly status = signal<Status>('idle');
  readonly error = signal<string | null>(null);
  readonly activeRegion = signal<Region | null>(null);
  readonly members = signal<readonly RegionMember[]>([]);

  /* ----- expedition: wild encounters + the shared living dex ----- */
  readonly caught = this.collection.caught;
  /** Dex numbers caught in their shiny variant — a separate collector's goal. */
  readonly shinyCaught = this.collection.shiny;
  readonly shinyCount = computed(() => this.shinyCaught().size);

  /** The last pouch write failed: memory is then ahead of storage. */
  private pouchUnsaved = false;

  /** The ball pouch (limited; restocked once a day, earned by catching). */
  readonly pouch = signal<BallPouch>(this.loadPouch());
  readonly ball = signal<BallId>('poke');
  readonly encounter = signal<ActiveEncounter | null>(null);
  readonly expeditionToast = signal<string | null>(null);
  /** Parameters of the toast's `{0}` slots (the template translates the sentence). */
  readonly toastParams = signal<readonly (string | number)[]>([]);
  /** Catch chance (%) of the current encounter with the *selected* ball. */
  readonly catchPct = computed(() => {
    const enc = this.encounter();
    return enc ? Math.round(catchChance(enc, this.ball()) * 100) : 0;
  });
  private roamStep = 0;
  /** Only the latest region load / location search may apply its answer. */
  private regionSeq = 0;
  private searchSeq = 0;
  /** The pending throw's timer (cancelled when the encounter changes). */
  private throwTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelThrow());
    // Another tab threw or earned balls: adopt its pouch.
    this.save.onExternalChange(POUCH_KEY, () => this.pouch.set(this.loadPouch()));
  }

  readonly regionCaughtCount = computed(() => {
    const r = this.activeRegion();
    return r ? regionCaught(this.caught(), r) : 0;
  });
  readonly regionCompletion = computed(() => {
    const r = this.activeRegion();
    return r ? regionCompletion(this.caught(), r) : 0;
  });

  /** Ball-throw suspense flag (drives the wiggle animation). */
  readonly throwing = signal(false);

  /** Per-region registration progress for the overview grid. */
  readonly regionProgress = computed(() => {
    const caught = this.caught();
    return REGIONS.map((region) => ({
      region,
      caught: regionCaught(caught, region),
      total: regionDexCount(region),
      pct: regionCompletion(caught, region),
    }));
  });

  /** Total species registered across the whole world. */
  readonly worldCaught = computed(() => this.caught().size);
  readonly worldTotal = 1025;

  isCaught(dex: number): boolean {
    return this.caught().has(dex);
  }

  setBall(ball: BallId): void {
    this.ball.set(ball);
  }

  /** Balls of a kind left in the pouch. */
  ballsLeft(ball: BallId): number {
    return this.pouch()[ball];
  }

  /** Find the next wild Pokémon in the active region (cancels a throw that is still wobbling). */
  roam(): void {
    const region = this.activeRegion();
    if (!region) return;
    this.cancelThrow();
    this.restockIfNewDay();
    this.roamStep += 1;
    const enc = rollEncounter(
      region,
      `${this.roamStep}-${Math.floor(Math.random() * 1e9)}`,
      this.caught(),
    );
    const member = this.members().find((m) => m.dex === enc.dex);
    const shiny = Math.random() < 1 / SHINY_ODDS;
    this.encounter.set({
      ...enc,
      slug: member?.slug ?? '',
      displayName: member?.name ?? `#${enc.dex}`,
      sprite: shiny
        ? shinySpriteFor(enc.dex)
        : (member?.sprite ?? `${SPRITE_BASE}/pokemon/${enc.dex}.png`),
      shiny,
      caught: false,
    });
    this.setToast(shiny ? `✨ A shiny ${member?.name ?? 'Pokémon'} appeared!` : null);
    this.cry.play(enc.dex, 0.35);
  }

  /**
   * Throw the selected ball (it is used up) — a short wiggle of suspense, then the result.
   * A rare Pokémon may flee after breaking free; a catch earns balls.
   */
  throwBall(): void {
    const enc = this.encounter();
    const ball = this.ball();
    if (!enc || enc.caught || this.throwing()) return;
    const pouch = this.latestPouch();
    if (pouch[ball] <= 0) {
      this.pouch.set(pouch);
      this.setToast('No {0} left — pick another ball.', [BALLS[ball].label]);
      return;
    }
    this.setPouch(spendBall(pouch, ball));
    const success = attemptCatch(enc, ball, Math.random());
    const flees = !success && fleesAfterMiss(enc, Math.random());
    this.throwing.set(true);
    this.setToast(null);
    this.throwTimer = setTimeout(() => {
      this.throwTimer = null;
      this.throwing.set(false);
      // The encounter changed meanwhile (roam / back / flee): drop the stale result.
      if (this.encounter() !== enc) return;
      if (success) {
        this.registerCatch(enc);
      } else if (flees) {
        this.encounter.set(null);
        this.setToast('{0} broke free and fled!', [
          enc.slug ? this.names.name(enc.slug) : enc.displayName,
        ]);
      } else {
        this.setToast(`Oh no! ${enc.displayName} broke free!`);
      }
    }, THROW_MS);
  }

  fleeEncounter(): void {
    this.cancelThrow();
    this.encounter.set(null);
    this.setToast(null);
  }

  private registerCatch(enc: ActiveEncounter): void {
    const isNew = !this.collection.isCaught(enc.dex);
    // The shared living dex: the Pokédex, the HUD and the Profile see it at once.
    this.collection.register(enc.dex, { shiny: enc.shiny, source: 'world' });
    recordProgress({ kind: 'catch', dex: enc.dex });
    const bounty = catchBounty(enc, isNew);
    this.setPouch(addBalls(this.latestPouch(), bounty));
    this.encounter.set({ ...enc, caught: true });
    this.setToast(
      enc.shiny
        ? `✨ Gotcha! A shiny ${enc.displayName} joined your dex!`
        : `Gotcha! ${enc.displayName} was registered to your dex.`,
    );
    this.cry.play(enc.dex, 0.4);
  }

  private cancelThrow(): void {
    if (this.throwTimer !== null) clearTimeout(this.throwTimer);
    this.throwTimer = null;
    this.throwing.set(false);
  }

  private setToast(text: string | null, params: readonly (string | number)[] = []): void {
    this.expeditionToast.set(text);
    this.toastParams.set(params);
  }

  private loadPouch(): BallPouch {
    const raw = this.save.read<unknown>(POUCH_KEY, null);
    const pouch = raw === null ? STARTER_POUCH : parsePouch(raw);
    const day =
      raw && typeof raw === 'object' && typeof (raw as { day?: unknown }).day === 'string'
        ? (raw as { day: string }).day
        : '';
    return day === dailyKey() ? pouch : this.persistPouch(dailyRestock(pouch));
  }

  /** The pouch is restocked once per UTC day. */
  private restockIfNewDay(): void {
    const raw = this.save.read<unknown>(POUCH_KEY, null);
    const day =
      raw && typeof raw === 'object' && typeof (raw as { day?: unknown }).day === 'string'
        ? (raw as { day: string }).day
        : '';
    if (day !== dailyKey()) this.setPouch(dailyRestock(this.latestPouch()));
  }

  /** The pouch to build a change on: another tab may have used or earned balls. */
  private latestPouch(): BallPouch {
    return this.pouchUnsaved ? this.pouch() : this.loadPouch();
  }

  private setPouch(pouch: BallPouch): void {
    this.pouch.set(this.persistPouch(pouch));
  }

  private persistPouch(pouch: BallPouch): BallPouch {
    const stored: StoredPouch = { ...pouch, day: dailyKey() };
    this.pouchUnsaved = !this.save.write(POUCH_KEY, stored);
    return pouch;
  }

  /** A located Pokémon to highlight after a search. */
  readonly sighting = signal<Sighting | null>(null);
  readonly searchError = signal<string | null>(null);

  readonly count = computed(() => this.members().length);

  /** Load and display the native Pokémon of a region. */
  async select(region: Region): Promise<void> {
    if (this.activeRegion()?.id === region.id && this.status() === 'ready') return;
    // A new region never inherits the previous one's encounter (or its pending throw).
    this.cancelThrow();
    this.encounter.set(null);
    this.setToast(null);
    const seq = ++this.regionSeq;
    // Picking a region overrides a location search that is still running.
    this.searchSeq += 1;
    this.status.set('loading');
    this.error.set(null);
    this.activeRegion.set(region);
    this.members.set([]);
    try {
      const gen = await this.api.generation(region.generation);
      if (seq !== this.regionSeq) return;
      const members = gen.pokemon_species
        .map((s) => idFromUrl(s.url))
        .filter((dex) => Number.isFinite(dex) && dex >= 1 && dex <= SPECIES_MAX)
        .sort((a, b) => a - b)
        .map<RegionMember>((dex) => {
          const slug = gen.pokemon_species.find((s) => idFromUrl(s.url) === dex)?.name ?? `#${dex}`;
          return { dex, slug, name: titleCase(slug), sprite: spriteFor(dex) };
        });
      this.members.set(members);
      this.status.set('ready');
    } catch {
      if (seq !== this.regionSeq) return;
      this.error.set('Could not reach the region right now. Please try again.');
      this.status.set('error');
    }
  }

  /** Resolve a Pokémon name or dex number to its debut region. */
  async locate(query: string): Promise<void> {
    this.searchError.set(null);
    this.sighting.set(null);
    const seq = ++this.searchSeq;
    if (!query.trim()) return;
    // "#25" must not reach the API path, and "Mr. Mime" is "mr-mime" there.
    const num = parseDexNumber(query);
    try {
      // A German name ("Glurak") only resolves once the name list has arrived.
      if (this.i18n.isGerman()) await this.names.load();
      const term =
        num !== null ? String(num) : (this.names.slugFor(query) ?? normalizePokemonQuery(query));
      if (!term) throw new Error('nothing to search for');
      const dto = await this.api.pokemon(term);
      if (seq !== this.searchSeq) return;
      const region = regionForDex(dto.id);
      if (!region) {
        this.searchError.set(`${titleCase(dto.name)} roams beyond the charted regions.`);
        return;
      }
      this.sighting.set({ dex: dto.id, slug: dto.name, name: titleCase(dto.name), region });
      await this.select(region);
    } catch {
      if (seq !== this.searchSeq) return;
      this.searchError.set(`No Pokémon called “${query.trim()}” was found.`);
    }
  }

  /** Clear an active search highlight. */
  clearSearch(): void {
    this.searchSeq += 1;
    this.sighting.set(null);
    this.searchError.set(null);
  }

  /** Return to the region picker. */
  back(): void {
    this.regionSeq += 1;
    this.cancelThrow();
    this.status.set('idle');
    this.activeRegion.set(null);
    this.members.set([]);
    this.encounter.set(null);
    this.setToast(null);
    this.clearSearch();
  }
}
