import { I18nService } from '../../core/i18n/i18n.service';
import { StateComponent } from '../../core/ui/state/state';
import { ResearchStarsComponent } from '../../core/ui/research-stars/research-stars';
import { CollectionService } from '../../core/collection/collection.service';
import { SaveService } from '../../core/storage/save.service';
import { SPECIES_KEY, starsOf, type Star } from '../../game/progress/species';
import { readSpecies } from '../../game/progress/store';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { Location } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { PokemonDetailService } from './pokemon-detail.service';
import { StatRadarComponent } from '../../core/ui/stat-radar/stat-radar';
import { EvolutionTreeComponent } from './evolution-tree';
import { StatBarComponent } from '../../core/ui/stat-bar/stat-bar';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { IconComponent } from '../../core/ui/icon/icon';
import { CryService } from '../../core/audio/cry.service';
import { PokedexService } from '../pokedex/pokedex.service';
import { TeamBuilderService } from '../team-builder/team-builder.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import { kgToLbs, metersToFeet, padId, titleCase } from '../../core/ui/format';
import { animatedSprite, officialArtwork } from '../../core/api/pokeapi-endpoints';
import { groupDefenses } from '../../core/utils/type-chart';
import { onSwipe } from '../../core/ui/gestures';
import { HapticsService } from '../../core/haptics/haptics.service';
import {
  learnsetVersionGroups,
  movesForVersion,
  type AbilityInfo,
  type MoveInfo,
  type PokemonStats,
  type VersionMove,
} from '../../core/models/pokemon.model';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ShortcutsService } from '../../core/ui/keyboard';
import { NATIONAL_DEX_MAX, isNationalDexId } from '../../core/utils/dex';
import { PageTitleService } from '../../core/i18n/translated-title.strategy';
import { MoveNamePipe, SpeciesNamePipe, SpeciesNamesService } from '../../core/api/species-names';
import { HeavyAssetPolicy } from '../../core/update/heavy-assets';
import { LocaleNumberPipe, LocalePercentPipe } from '../../core/i18n/i18n.pipes';
import { FORM_INDEX_LOADER, type FormSpecies } from '../../core/api/form-index';
import { RadioGroupDirective } from '../../core/ui/radio-group/radio-group';

type MoveTab = 'level-up' | 'machine' | 'egg' | 'tutor' | 'other';

const ZERO_STATS: PokemonStats = {
  hp: 0,
  attack: 0,
  defense: 0,
  'special-attack': 0,
  'special-defense': 0,
  speed: 0,
};
const DEX_MAX = NATIONAL_DEX_MAX;

/** What to do for each research star. */
const RESEARCH_GOALS: Readonly<Record<Star['id'], string>> = {
  seen: 'Seen',
  caught: 'Caught',
  used: 'Fought with it',
  won: 'Won with it',
  trained: 'Trained',
};

/** Egg-group slugs whose title-cased form is not the games' name. */
const EGG_GROUP_LABELS: Readonly<Record<string, string>> = {
  ground: 'Field',
  water1: 'Water 1',
  water2: 'Water 2',
  water3: 'Water 3',
  humanshape: 'Human-Like',
  indeterminate: 'Amorphous',
};

@Component({
  selector: 'pv-pokemon-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RadioGroupDirective,
    TranslatePipe,
    SpeciesNamePipe,
    MoveNamePipe,
    LocaleNumberPipe,
    LocalePercentPipe,
    StateComponent,
    ResearchStarsComponent,
    StatRadarComponent,
    EvolutionTreeComponent,
    StatBarComponent,
    TypeBadgeComponent,
    IconComponent,
    RouterLink,
  ],
  templateUrl: './pokemon-detail.html',
  styleUrl: './pokemon-detail.scss',
  host: { '(document:keydown)': 'onKey($event)' },
})
export class PokemonDetailComponent {
  readonly id = input.required<string>();

  protected readonly i18n = inject(I18nService);
  protected readonly store = inject(PokemonDetailService);
  protected readonly cry = inject(CryService);
  private readonly dex = inject(PokedexService);
  private readonly team = inject(TeamBuilderService);
  private readonly toast = inject(ToastService);
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly save = inject(SaveService);
  private readonly collection = inject(CollectionService);
  private readonly haptics = inject(HapticsService);
  protected readonly names = inject(SpeciesNamesService);
  /** Reduced motion, Data Saver and 2G keep the still sprite (no GIF download). */
  private readonly animationAllowed = inject(HeavyAssetPolicy).animatedSprites();

  protected readonly shiny = signal(false);
  protected readonly back = signal(false);
  protected readonly animated = signal(this.animationAllowed);
  protected readonly sparkle = signal(0);
  protected readonly revealed = signal(false);
  protected readonly moveTab = signal<MoveTab>('level-up');
  protected readonly bstShown = signal(0);
  protected readonly addedToTeam = signal(false);

  /** Lazily-loaded ability/move detail, keyed by name. */
  protected readonly expandedAbility = signal<string | null>(null);
  protected readonly abilityInfo = signal<Record<string, AbilityInfo>>({});
  protected readonly expandedMove = signal<string | null>(null);
  protected readonly moveInfo = signal<Record<string, MoveInfo>>({});
  /** Names whose ability / move details failed to load (shown with a retry). */
  protected readonly abilityError = signal<ReadonlySet<string>>(new Set());
  protected readonly moveError = signal<ReadonlySet<string>>(new Set());
  /** Learnset game: null = the newest one the species appears in. */
  protected readonly versionGroup = signal<string | null>(null);
  private readonly shortcuts = inject(ShortcutsService);

  private readonly forms = signal<readonly FormSpecies[]>([]);
  /** The Forms Lab entry of this species, when it has other forms; a load error hides the link. */
  protected readonly formsSlug = computed(() => {
    const id = this.pokemon()?.speciesId;
    return this.forms().find((e) => e.species === id)?.slug ?? null;
  });

  private readonly speciesLog = signal(readSpecies(this.save));
  /** Research stars; null for a form, whose battles do not count for its species. */
  protected readonly research = computed(() => {
    const id = this.pokemon()?.id;
    if (!id || !isNationalDexId(id)) return null;
    const goals = starsOf(this.speciesLog()[id], this.collection.isCaught(id)).map((star) => ({
      ...star,
      label: RESEARCH_GOALS[star.id],
    }));
    return { goals, done: goals.filter((goal) => goal.done).length };
  });

  protected readonly titleCase = titleCase;
  protected readonly padId = padId;
  protected readonly metersToFeet = metersToFeet;
  protected readonly kgToLbs = kgToLbs;

  protected readonly statLabels: { key: keyof PokemonStats; name: string }[] = [
    { key: 'hp', name: 'HP' },
    { key: 'attack', name: 'Attack' },
    { key: 'defense', name: 'Defense' },
    { key: 'special-attack', name: 'Sp. Atk' },
    { key: 'special-defense', name: 'Sp. Def' },
    { key: 'speed', name: 'Speed' },
  ];

  protected readonly moveTabs: { id: MoveTab; label: string; method: string }[] = [
    { id: 'level-up', label: 'Level up', method: 'level-up' },
    { id: 'machine', label: 'TM/HM', method: 'machine' },
    { id: 'egg', label: 'Egg', method: 'egg' },
    { id: 'tutor', label: 'Tutor', method: 'tutor' },
    { id: 'other', label: 'Other', method: 'other' },
  ];

  private readonly pokemon = computed(() => this.store.state()?.pokemon ?? null);
  protected readonly accent = computed(() => `var(--type-${this.pokemon()?.types[0] ?? 'normal'})`);
  protected readonly accent2 = computed(
    () => `var(--type-${this.pokemon()?.types[1] ?? this.pokemon()?.types[0] ?? 'normal'})`,
  );

  /**
   * The current sprite from the (animated × back × shiny) table. A missing back sprite falls
   * back to the front one, so the image never breaks.
   */
  protected readonly spriteSrc = computed(() => {
    const p = this.pokemon();
    if (!p) return '';
    const s = p.sprites;
    const shiny = this.shiny();
    if (this.animated()) {
      if (this.back()) {
        const back = shiny ? s.animatedBackShiny : s.animatedBack;
        if (back) return back;
      }
      return shiny
        ? (s.animatedFrontShiny ?? animatedSprite(p.id, true))
        : (s.animatedFront ?? animatedSprite(p.id));
    }
    if (this.back()) {
      const back = shiny ? s.backShiny : s.back;
      if (back) return back;
    }
    return shiny ? s.shiny : s.default;
  });

  protected readonly hasAnimated = computed(
    () => this.animationAllowed && !!this.pokemon()?.sprites.animatedFront,
  );
  /** Whether any back sprite exists (otherwise the Front/Back toggle is hidden). */
  protected readonly hasBack = computed(() => {
    const s = this.pokemon()?.sprites;
    return !!(s?.back || s?.animatedBack);
  });

  /** Stats fed to the bars/radar — zero until revealed so they animate up. */
  protected readonly shownStats = computed<PokemonStats>(() =>
    this.revealed() ? (this.pokemon()?.stats ?? ZERO_STATS) : ZERO_STATS,
  );
  protected readonly bestStat = computed(() => {
    const s = this.pokemon()?.stats;
    return s ? Math.max(...this.statLabels.map((l) => s[l.key])) : 0;
  });

  protected readonly matchups = computed(() => {
    const p = this.pokemon();
    return p ? groupDefenses(p.types) : null;
  });

  /** Gender split from the species gender-rate (eighths female; -1 genderless). */
  protected readonly gender = computed(() => {
    const rate = this.store.state()?.species.genderRate ?? -1;
    if (rate < 0) return null;
    const female = (rate / 8) * 100;
    return { female, male: 100 - female };
  });

  /**
   * The National Dex number prev/next step from: the route's number while it loads, else the
   * loaded Pokémon's species — so a form (/pokemon/10034, Mega Charizard X) steps to #5 / #7.
   */
  private readonly dexNumber = computed(() => {
    const fromRoute = Number(this.id());
    if (isNationalDexId(fromRoute)) return fromRoute;
    const p = this.pokemon();
    if (p && isNationalDexId(p.speciesId)) return p.speciesId;
    return p && isNationalDexId(p.id) ? p.id : 1;
  });
  protected readonly prevId = computed(() => {
    const id = this.dexNumber();
    return id > 1 ? id - 1 : DEX_MAX;
  });
  protected readonly nextId = computed(() => {
    const id = this.dexNumber();
    return id < DEX_MAX ? id + 1 : 1;
  });

  protected readonly isFavorite = computed(() => {
    const p = this.pokemon();
    return p ? this.dex.isFavorite(p.id) : false;
  });
  protected readonly teamFull = computed(() => this.team.full());

  /** Games (version groups) the learnset covers, newest first. */
  protected readonly versionGroups = computed(() =>
    learnsetVersionGroups(this.pokemon()?.moves ?? []),
  );
  protected readonly activeVersionGroup = computed(() => {
    const all = this.versionGroups();
    const chosen = this.versionGroup();
    return chosen && all.includes(chosen) ? chosen : (all[0] ?? null);
  });

  /** Moves of the active game and tab (method), with that game's level. */
  protected readonly visibleMoves = computed<VersionMove[]>(() => {
    const moves = this.pokemon()?.moves ?? [];
    const method = this.moveTabs.find((t) => t.id === this.moveTab())?.method ?? 'level-up';
    // Within a level, order by the name on screen.
    return movesForVersion(moves, this.activeVersionGroup(), method).sort(
      (a, b) => a.level - b.level || this.names.move(a.name).localeCompare(this.names.move(b.name)),
    );
  });

  protected eggGroupLabel(slug: string): string {
    return EGG_GROUP_LABELS[slug] ?? titleCase(slug);
  }

  /** "generation-iii" → "Generation III" (the numeral is Roman, the word is the same in German). */
  protected generationLabel(slug: string): string {
    const [word, numeral = ''] = slug.split('-');
    return `${titleCase(word!)} ${numeral.toUpperCase()}`.trim();
  }

  protected onVersionGroup(event: Event): void {
    this.versionGroup.set((event.target as HTMLSelectElement).value || null);
  }

  private readonly destroyRef = inject(DestroyRef);
  private revealTimer: ReturnType<typeof setTimeout> | undefined;
  private countUpFrame = 0;

  constructor() {
    // A battle won in another tab shows up here at once.
    this.save.onExternalChange(
      SPECIES_KEY,
      () => this.speciesLog.set(readSpecies(this.save)),
      this.destroyRef,
    );
    // Document title carries the Pokémon's name ("Pikachu · Pokémon · PokéVerse Arena").
    const pageTitle = inject(PageTitleService);
    inject(FORM_INDEX_LOADER)().then(
      (list) => this.forms.set(list),
      () => undefined,
    );
    effect(() => {
      const p = this.pokemon();
      pageTitle.setSubject(p ? this.names.name(p.name) : null);
    });
    inject(DestroyRef).onDestroy(() => {
      pageTitle.setSubject(null);
      clearTimeout(this.revealTimer);
      cancelAnimationFrame(this.countUpFrame);
    });

    effect(() => {
      const id = this.id();
      this.shiny.set(false);
      this.back.set(false);
      this.moveTab.set('level-up');
      this.revealed.set(false);
      this.addedToTeam.set(false);
      this.expandedAbility.set(null);
      this.expandedMove.set(null);
      this.versionGroup.set(null);
      // A stale (overtaken) load resolves false and must not re-run the reveal.
      void this.store.load(id.toLowerCase()).then((shown) => {
        if (shown) this.onLoaded();
      });
    });

    // Swipe left → next entry, swipe right → previous (mirrors ←/→ keys). Touch and pen only:
    // dragging the mouse to select text is not a swipe.
    afterNextRender(() => {
      const el = this.host.nativeElement;
      let gestureOk = false;
      const down = (ev: PointerEvent) => {
        const target = ev.target instanceof Element ? ev.target : null;
        gestureOk =
          ev.pointerType !== 'mouse' &&
          !target?.closest('button, a, input, select, textarea, .evo-scroll, .moves');
      };
      el.addEventListener('pointerdown', down, { capture: true, passive: true });
      const off = onSwipe(
        el,
        ({ dir }) => {
          if (!gestureOk || dir === null) return;
          if (typeof getSelection === 'function' && getSelection()?.toString()) return;
          if (dir === 'left') {
            this.haptics.fire('select');
            this.go(this.nextId());
          } else if (dir === 'right') {
            this.haptics.fire('select');
            this.go(this.prevId());
          }
        },
        { threshold: 60 },
      );
      this.destroyRef.onDestroy(() => {
        off();
        el.removeEventListener('pointerdown', down, { capture: true });
      });
    });
  }

  protected reload(): void {
    void this.store.load(this.id().toLowerCase()).then((shown) => {
      if (shown) this.onLoaded();
    });
  }

  private onLoaded(): void {
    // The load has just marked this species as seen.
    this.speciesLog.set(readSpecies(this.save));
    // Trigger the stat-bar / radar grow-in on the next frame.
    clearTimeout(this.revealTimer);
    this.revealTimer = setTimeout(() => this.revealed.set(true), 40);
    this.countUpBst();
    void this.dex.ensureLoaded();
  }

  private countUpBst(): void {
    cancelAnimationFrame(this.countUpFrame);
    const target = this.pokemon()?.baseStatTotal ?? 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 700);
      this.bstShown.set(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) this.countUpFrame = requestAnimationFrame(step);
    };
    this.countUpFrame = requestAnimationFrame(step);
  }

  protected toggleShiny(): void {
    this.shiny.update((v) => !v);
    if (this.shiny()) {
      this.sparkle.update((n) => n + 1);
      const p = this.pokemon();
      if (p) this.cry.play(p.id);
    }
  }

  protected toggleBack(): void {
    this.back.update((v) => !v);
  }

  protected toggleAnimated(): void {
    this.animated.update((v) => !v);
  }

  protected playCry(): void {
    const p = this.pokemon();
    if (p) this.cry.play(p.id);
  }

  protected toggleFavorite(): void {
    const p = this.pokemon();
    if (p) this.dex.toggleFavorite(p.id);
  }

  protected async addToTeam(): Promise<void> {
    const p = this.pokemon();
    if (!p || this.team.full()) return;
    const added = await this.team.add(p.name);
    // Another Pokémon may be on screen by now.
    if (this.pokemon()?.id !== p.id) return;
    if (added) this.addedToTeam.set(true);
    else
      this.toast.show({
        title: 'Could not add to your team',
        text: 'Check your connection and try again.',
        icon: 'triangle-alert',
        kind: 'error',
      });
  }

  protected toggleAbility(name: string): void {
    if (this.expandedAbility() === name) {
      this.expandedAbility.set(null);
      return;
    }
    this.expandedAbility.set(name);
    if (!this.abilityInfo()[name]) this.loadAbility(name);
  }

  /** Fetch an ability's text; a failure shows "Couldn't load" with a retry, never endless loading. */
  protected loadAbility(name: string): void {
    this.abilityError.update((s) => without(s, name));
    this.store.ability(name).then(
      (info) => this.abilityInfo.update((m) => ({ ...m, [name]: info })),
      () => this.abilityError.update((s) => new Set(s).add(name)),
    );
  }

  protected toggleMove(name: string): void {
    if (this.expandedMove() === name) {
      this.expandedMove.set(null);
      return;
    }
    this.expandedMove.set(name);
    if (!this.moveInfo()[name]) this.loadMove(name);
  }

  protected loadMove(name: string): void {
    this.moveError.update((s) => without(s, name));
    this.store.move(name).then(
      (info) => this.moveInfo.update((m) => ({ ...m, [name]: info })),
      () => this.moveError.update((s) => new Set(s).add(name)),
    );
  }

  protected go(id: number): void {
    void this.router.navigate(['/pokemon', id]);
  }

  protected goBack(): void {
    this.location.back();
  }

  /**
   * ←/→ step through the dex, `s` toggles shiny. Never with a modifier (Alt+← is the browser's
   * Back, Ctrl+S is "save"), on key repeat, while typing, behind a dialog or when single-key
   * shortcuts are switched off.
   */
  protected onKey(event: KeyboardEvent): void {
    if (!this.shortcuts.accepts(event)) return;
    if (event.key === 'ArrowLeft') this.go(this.prevId());
    else if (event.key === 'ArrowRight') this.go(this.nextId());
    else if (event.key === 's') this.toggleShiny();
  }

  protected onSpriteError(event: Event): void {
    const img = event.target as HTMLImageElement;
    const p = this.pokemon();
    if (!p) return;
    const fb = this.shiny() ? officialArtwork(p.id, true) : officialArtwork(p.id);
    if (img.src !== fb) {
      img.src = fb;
      this.animated.set(false);
    }
  }
}

function without(set: ReadonlySet<string>, name: string): ReadonlySet<string> {
  if (!set.has(name)) return set;
  const next = new Set(set);
  next.delete(name);
  return next;
}
