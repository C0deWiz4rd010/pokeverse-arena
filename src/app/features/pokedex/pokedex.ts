import { StateComponent } from '../../core/ui/state/state';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink, type ParamMap } from '@angular/router';
import { ShortcutsService } from '../../core/ui/keyboard';
import { OverlayService } from '../../core/ui/modal/overlay.service';
import { asGeneration, spriteUrl } from '../../core/utils/dex';
import { PokedexService } from './pokedex.service';
import { PokemonCardComponent, type QuickviewRequest } from './pokemon-card';
import { PokemonQuickviewComponent } from './pokemon-quickview';
import { PokemonCompareComponent } from './pokemon-compare';
import { WhosThatComponent } from './whos-that';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { IconComponent } from '../../core/ui/icon/icon';
import { CryService } from '../../core/audio/cry.service';
import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import { titleCase } from '../../core/ui/format';
import { asSort, asView, parseTypes, type DexSort, type DexView } from './pokedex-filter';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LocaleNumberPipe, PluralPipe } from '../../core/i18n/i18n.pipes';
import { SpeciesNamePipe } from '../../core/api/species-names';
import { RadioGroupDirective } from '../../core/ui/radio-group/radio-group';

interface SortOption {
  readonly id: DexSort;
  readonly label: string;
}
const SORTS: SortOption[] = [
  { id: 'id', label: '# Lowest' },
  { id: 'id-desc', label: '# Highest' },
  { id: 'name', label: 'Name A–Z' },
  { id: 'gen', label: 'Generation' },
  { id: 'type', label: 'Type' },
  { id: 'fav', label: 'Favorites' },
  { id: 'research', label: 'Research stars' },
  { id: 'random', label: 'Shuffle' },
];
/** Cards a phone renders in its first frame on a cold load; the rest follow while idle. */
const FIRST_CARDS = 12;
const whenIdle = (run: () => void) =>
  typeof requestIdleCallback === 'function'
    ? requestIdleCallback(run, { timeout: 500 })
    : setTimeout(run, 50);

const VIEWS: readonly { id: DexView; label: string; glyph: string }[] = [
  { id: 'gallery', label: 'Gallery', glyph: '▦' },
  { id: 'compact', label: 'Compact', glyph: '▤' },
  { id: 'list', label: 'List', glyph: '☰' },
];

@Component({
  selector: 'pv-pokedex',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    PluralPipe,
    LocaleNumberPipe,
    SpeciesNamePipe,
    RadioGroupDirective,
    StateComponent,
    PokemonCardComponent,
    PokemonQuickviewComponent,
    PokemonCompareComponent,
    WhosThatComponent,
    PageHeaderComponent,
    IconComponent,
    RouterLink,
  ],
  templateUrl: './pokedex.html',
  styleUrl: './pokedex.scss',
  host: {
    '(document:keydown.escape)': 'closeOverlays()',
    '(document:keydown)': 'onKey($event)',
  },
})
export class PokedexComponent {
  protected readonly store = inject(PokedexService);
  protected readonly cry = inject(CryService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly shortcuts = inject(ShortcutsService);
  private readonly overlays = inject(OverlayService);

  protected readonly types = POKEMON_TYPES;
  protected readonly spriteUrl = spriteUrl;

  /** Type filters are set (e.g. from a shared link) but the type data is still loading. */
  protected readonly awaitingTypes = computed(
    () => this.store.typeFilters().size > 0 && !this.store.enriched() && !this.store.enrichError(),
  );
  /** Type filters are set but the type data could not be loaded. */
  protected readonly typesUnavailable = computed(
    () => this.store.typeFilters().size > 0 && this.store.enrichError(),
  );

  /**
   * Scrolling the list dismisses an open quick view. A passive native listener that
   * only acts while a quick view is open (no change detection per scroll event); the
   * back-to-top button lives in the app shell.
   */
  private readonly onScroll = (): void => {
    if (this.quickview()) this.closeQuickview();
  };
  protected readonly generations = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  /** Placeholder cards shown while the index loads (shimmer skeleton). */
  protected readonly skeletons = Array.from({ length: 12 });
  protected readonly sorts = SORTS;
  protected readonly views = VIEWS;
  protected readonly titleCase = titleCase;

  protected readonly quickview = signal<QuickviewRequest | null>(null);
  protected readonly showCompare = signal(false);
  protected readonly showGame = signal(false);
  /** Filter panels (stats/gen pips + type chips) — collapsed by default on
   *  phones so the grid starts a full screen earlier. */
  protected readonly filtersOpen = signal(
    typeof matchMedia !== 'undefined' ? matchMedia('(min-width: 768px)').matches : true,
  );
  private restored = false;
  /** The query string this page wrote last — its own echo is not applied again. */
  private lastWritten: string | null = null;

  /** Grows in steps after the first cards are up. Only on a phone's first load: a later visit
   *  renders everything at once, so Back can restore the scroll position. */
  private readonly renderLimit = signal(
    this.store.count() === 0 &&
      typeof matchMedia !== 'undefined' &&
      matchMedia('(max-width: 767px)').matches
      ? FIRST_CARDS
      : Number.POSITIVE_INFINITY,
  );
  protected readonly cards = computed(() => this.store.visible().slice(0, this.renderLimit()));
  protected readonly allRendered = computed(
    () => this.cards().length >= this.store.visible().length,
  );

  private readonly sentinel = viewChild<ElementRef<HTMLElement>>('sentinel');

  constructor() {
    window.addEventListener('scroll', this.onScroll, { passive: true });
    inject(DestroyRef).onDestroy(() => window.removeEventListener('scroll', this.onScroll));
    void this.store.ensureLoaded();
    // Catches made in other modes this session show up at once.
    this.store.refreshCollection();
    // The URL is the source of truth: apply it on every change (Back, palette, deep links).
    this.route.queryParamMap
      .pipe(takeUntilDestroyed())
      .subscribe((params) => this.applyUrl(params));
    // The sentinel only exists once the list has rendered, so observe it whenever it appears.
    effect((onCleanup) => {
      const el = this.sentinel()?.nativeElement;
      if (!el || !('IntersectionObserver' in window)) return;
      const io = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting) && this.store.hasMore()) this.store.loadMore();
      });
      io.observe(el);
      onCleanup(() => io.disconnect());
    });
    effect((onCleanup) => {
      if (this.allRendered()) return;
      const shown = this.cards().length;
      if (!shown) return;
      let live = true;
      whenIdle(() => {
        if (live) this.renderLimit.set(shown + FIRST_CARDS);
      });
      onCleanup(() => (live = false));
    });
    // Keep the URL in sync with the live filter/sort/view state (shareable).
    effect(() => this.writeUrl());
  }

  protected onSearch(event: Event): void {
    this.store.setQuery((event.target as HTMLInputElement).value);
  }

  protected toggleType(type: PokemonType): void {
    this.store.toggleType(type);
  }

  protected onGeneration(event: Event): void {
    this.store.setGeneration(asGeneration((event.target as HTMLSelectElement).value));
  }

  protected retryTypes(): void {
    void this.store.retryEnrichment();
  }

  protected onSort(event: Event): void {
    this.store.setSort(asSort((event.target as HTMLSelectElement).value));
  }

  protected setView(view: DexView): void {
    this.store.setView(view);
  }

  protected onFavorite(id: number): void {
    this.store.toggleFavorite(id);
  }

  protected onCompareToggle(id: number): void {
    this.store.toggleCompare(id);
  }

  protected openCompare(): void {
    if (this.store.canCompare()) this.showCompare.set(true);
  }

  protected closeCompare(): void {
    this.showCompare.set(false);
  }

  protected removeCompare(id: number): void {
    this.store.toggleCompare(id);
    if (!this.store.canCompare()) this.showCompare.set(false);
  }

  protected openGame(): void {
    this.showGame.set(true);
  }

  protected closeGame(): void {
    this.showGame.set(false);
  }

  protected clear(): void {
    this.store.clearFilters();
    const input = document.querySelector<HTMLInputElement>('.search input');
    if (input) input.value = '';
  }

  protected openQuickview(req: QuickviewRequest): void {
    this.quickview.set(req);
  }

  protected closeQuickview(): void {
    this.quickview.set(null);
  }

  /**
   * Escape dismisses whichever Pokédex overlay is open (quick-view, compare, game) — but only
   * when it is the top layer: with the command palette opened above it, Escape closes the
   * palette alone (its own pvModal handles that) and hands the page back to this dialog.
   */
  protected closeOverlays(): void {
    if (this.overlays.depth() > 1) return;
    this.closeQuickview();
    this.showCompare.set(false);
    this.showGame.set(false);
  }

  /* ------------------------------------------------------- keyboard nav */

  /**
   * Page shortcuts: `/` search, `s` shiny, `f` favourite and arrows inside the grid. None fires
   * with a modifier, while typing, behind a dialog or when single-key shortcuts are switched
   * off in Settings; arrows only move between cards when a card has the focus.
   */
  protected onKey(event: KeyboardEvent): void {
    if (!this.shortcuts.accepts(event, { allowRepeat: event.key.startsWith('Arrow') })) return;
    if (event.key === '/') {
      event.preventDefault();
      document.querySelector<HTMLInputElement>('.search input')?.focus();
      return;
    }
    if (event.key === 's') {
      this.store.toggleShiny();
      return;
    }
    const current = (document.activeElement as HTMLElement | null)?.closest(
      '.grid .card',
    ) as HTMLElement | null;
    // Outside the grid the arrows keep their normal job (scrolling).
    if (!current) return;
    const cards = Array.from(document.querySelectorAll<HTMLElement>('.grid .card'));
    const i = cards.indexOf(current);
    if (event.key === 'f') {
      const id = Number(current.dataset['id']);
      if (id) this.store.toggleFavorite(id);
      return;
    }
    const cols = this.columns(cards);
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = i + 1;
        break;
      case 'ArrowLeft':
        next = i - 1;
        break;
      case 'ArrowDown':
        next = i + cols;
        break;
      case 'ArrowUp':
        next = i - cols;
        break;
      default:
        return;
    }
    event.preventDefault();
    const target = cards[Math.max(0, Math.min(cards.length - 1, next))];
    target?.querySelector<HTMLElement>('.card-link')?.focus();
  }

  /** How many cards sit in the first row (for up/down arrow steps). */
  private columns(cards: HTMLElement[]): number {
    if (cards.length < 2) return 1;
    const top = cards[0]!.offsetTop;
    let c = 1;
    while (c < cards.length && cards[c]!.offsetTop === top) c++;
    return c;
  }

  /* ----------------------------------------------------------- url sync */

  /**
   * Set (never toggle) the store from the URL. Filters missing from the URL are cleared;
   * sort, view and shiny are remembered preferences and only change when the URL names them.
   */
  private applyUrl(p: ParamMap): void {
    const own = this.lastWritten !== null && serializeParams(p) === this.lastWritten;
    // An echo is consumed once — a later external navigation to the same params must apply.
    if (own) this.lastWritten = null;
    if (!own) {
      this.store.setQuery(p.get('q') ?? '');
      this.store.setTypes(parseTypes(p.get('types')));
      this.store.setTypeMode(p.get('mode') === 'and' ? 'and' : 'or');
      this.store.setGeneration(asGeneration(p.get('gen')));
      this.store.setFavOnly(p.get('fav') === '1');
      this.store.setUnfinishedOnly(p.get('unfinished') === '1');
      const sort = p.get('sort');
      // `random` reshuffles on every set, so only apply a different sort.
      if (sort !== null && asSort(sort) !== this.store.sort()) this.store.setSort(asSort(sort));
      if (p.has('view')) this.store.setView(asView(p.get('view')));
      if (p.has('shiny')) this.store.setShiny(p.get('shiny') === '1');
    }
    this.restored = true;
  }

  private writeUrl(): void {
    // Touch every signal so the effect tracks them.
    const q = this.store.query();
    const types = [...this.store.typeFilters()];
    const mode = this.store.typeMode();
    const gen = this.store.generationFilter();
    const sort = this.store.sort();
    const view = this.store.view();
    const shiny = this.store.shiny();
    const fav = this.store.favOnly();
    const unfinished = this.store.unfinishedOnly();
    if (!this.restored) return;
    const queryParams = {
      q: q || null,
      types: types.length ? types.join(',') : null,
      mode: mode === 'and' ? 'and' : null,
      gen: gen ?? null,
      sort: sort === 'id' ? null : sort,
      view: view === 'gallery' ? null : view,
      shiny: shiny ? '1' : null,
      fav: fav ? '1' : null,
      unfinished: unfinished ? '1' : null,
    };
    const serialized = serializeParams(queryParams);
    if (serialized === serializeParams(this.route.snapshot.queryParamMap)) return;
    this.lastWritten = serialized;
    void this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl: true });
  }
}

const URL_KEYS = [
  'q',
  'types',
  'mode',
  'gen',
  'sort',
  'view',
  'shiny',
  'fav',
  'unfinished',
] as const;

/** Stable string of the Pokédex query params (from a ParamMap or the params to write). */
function serializeParams(p: ParamMap | Readonly<Record<string, string | number | null>>): string {
  const get = (k: string): string | null => {
    if ('get' in p && typeof p.get === 'function') return (p as ParamMap).get(k);
    const v = (p as Readonly<Record<string, string | number | null>>)[k];
    return v === null || v === undefined ? null : String(v);
  };
  return URL_KEYS.map((k) => `${k}=${get(k) ?? ''}`).join('&');
}
