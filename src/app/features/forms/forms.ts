import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  FORM_INDEX_LOADER,
  type FormEntry,
  type FormKind,
  type FormSpecies,
} from '../../core/api/form-index';
import { officialArtwork } from '../../core/api/pokeapi-endpoints';
import { SpeciesNamesService } from '../../core/api/species-names';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocaleNumberPipe } from '../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { titleCase } from '../../core/ui/format';
import { IconComponent } from '../../core/ui/icon/icon';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { RadioGroupDirective } from '../../core/ui/radio-group/radio-group';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { StateComponent } from '../../core/ui/state/state';
import { ToastService } from '../../core/ui/toast/toast.service';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { GENERATION_COUNT, asGeneration, spriteUrl } from '../../core/utils/dex';
import {
  POKEMON_TYPES,
  groupDefenses,
  isPokemonType,
  type PokemonType,
} from '../../core/utils/type-chart';
import { diffForms, filterForms, statTotal } from '../../game/forms/compare';
import { IMMUNITY_ABILITIES } from '../../game/team/team-rating';
import { TeamBuilderService } from '../team-builder/team-builder.service';

const PAGE = 48;
const SLUG = /^[a-z0-9-]{1,40}$/;
const KINDS: readonly { id: FormKind; label: string }[] = [
  { id: 'mega', label: 'Mega' },
  { id: 'primal', label: 'Primal' },
  { id: 'regional', label: 'Regional' },
  { id: 'other', label: 'Other' },
];
const STAT_NAMES = ['HP', 'Attack', 'Defense', 'Sp. Atk', 'Sp. Def', 'Speed'];

/** Compare a Pokémon with its Megas, regional and other forms. The choice lives in the URL. */
@Component({
  selector: 'pv-forms-lab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    TranslatePipe,
    LocaleNumberPipe,
    PageHeaderComponent,
    RadioGroupDirective,
    SpinnerComponent,
    StateComponent,
    IconComponent,
    TypeBadgeComponent,
  ],
  templateUrl: './forms.html',
  styleUrl: './forms.scss',
})
export class FormsLabComponent {
  /* Query parameters; untrusted, so only known values count. */
  readonly s = input<string>();
  readonly f = input<string>();
  readonly kind = input<string>();
  readonly type = input<string>();
  readonly gen = input<string>();

  protected readonly i18n = inject(I18nService);
  private readonly names = inject(SpeciesNamesService);
  private readonly loader = inject(FORM_INDEX_LOADER);
  private readonly router = inject(Router);
  private readonly team = inject(TeamBuilderService);
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly kinds = KINDS;
  protected readonly types = POKEMON_TYPES;
  protected readonly gens = Array.from({ length: GENERATION_COUNT }, (_, i) => i + 1);
  protected readonly titleCase = titleCase;
  protected readonly artwork = officialArtwork;
  protected readonly sprite = spriteUrl;

  protected readonly list = signal<readonly FormSpecies[] | null>(null);
  protected readonly failed = signal(false);
  protected readonly text = signal('');
  protected readonly adding = signal(false);

  protected readonly activeKind = computed(
    () => KINDS.find((k) => k.id === this.kind())?.id ?? null,
  );
  protected readonly activeType = computed((): PokemonType | null => {
    const type = this.type();
    return type && isPokemonType(type) ? type : null;
  });
  protected readonly activeGen = computed(() => asGeneration(this.gen()));
  protected readonly filtered = computed(() =>
    filterForms(this.list() ?? [], {
      text: this.text(),
      kind: this.activeKind(),
      type: this.activeType(),
      gen: this.activeGen(),
    }),
  );
  /** Back to the first page whenever the result changes. */
  protected readonly shown = linkedSignal({ source: this.filtered, computation: () => PAGE });

  protected readonly selected = computed(() => {
    const slug = this.s();
    if (!slug || !SLUG.test(slug)) return null;
    return this.list()?.find((e) => e.slug === slug) ?? null;
  });
  protected readonly form = computed(() => {
    const entry = this.selected();
    return entry ? (entry.forms.find((x) => x.slug === this.f()) ?? entry.forms[0]!) : null;
  });

  protected readonly view = computed(() => {
    const entry = this.selected();
    const form = this.form();
    if (!entry || !form) return null;
    const base = entry.base;
    const diff = diffForms(base, form);
    return {
      entry,
      base,
      form,
      columns: [base, form],
      rows: STAT_NAMES.map((label, i) => ({
        label,
        base: base.stats[i]!,
        form: form.stats[i]!,
        diff: diff.stats[i]!,
      })),
      total: { base: statTotal(base), form: statTotal(form), diff: diff.total },
      changes: [
        { label: 'New weakness', types: diff.newlyWeak },
        { label: 'No longer weak to', types: diff.noLongerWeak },
        { label: 'New resistance', types: diff.newlyResisted },
      ].filter((c) => c.types.length),
      matchups: [base, form].map((entry) => {
        const groups = groupDefenses(entry.types);
        return {
          entry,
          groups: [
            { label: 'Weak to', types: [...groups.x4, ...groups.x2] },
            { label: 'Resists', types: [...groups.half, ...groups.quarter, ...groups.immune] },
          ],
          immunities: entry.abilities.flatMap((a) =>
            (IMMUNITY_ABILITIES[a.name] ?? []).map((type) => ({ ability: a.name, type })),
          ),
        };
      }),
    };
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.failed.set(false);
    this.loader().then(
      (list) => this.list.set(list),
      () => this.failed.set(true),
    );
  }

  /** The form's name in the language on screen. */
  protected name(entry: FormEntry): string {
    return this.i18n.isGerman() ? entry.de : entry.en;
  }

  protected speciesName(entry: FormSpecies): string {
    return this.names.loaded() ? this.name(entry.base) : entry.base.en;
  }

  /** "Mega ×2 · Regional" */
  protected summary(entry: FormSpecies): string {
    return KINDS.map(({ id, label }) => {
      const n = entry.forms.filter((x) => x.kind === id).length;
      return n ? `${this.i18n.t(label)}${n > 1 ? ` ×${n}` : ''}` : '';
    })
      .filter(Boolean)
      .join(' · ');
  }

  protected signed(n: number): string {
    return n > 0 ? `▲ +${n}` : n < 0 ? `▼ ${n}` : '±0';
  }

  protected setFilter(key: 'kind' | 'type' | 'gen', value: string | null): void {
    void this.patch({ [key]: value || null });
  }

  protected onSelect(event: Event, key: 'type' | 'gen'): void {
    this.setFilter(key, (event.target as HTMLSelectElement).value);
  }

  protected onSearch(event: Event): void {
    this.text.set((event.target as HTMLInputElement).value.slice(0, 40));
  }

  protected clearFilters(): void {
    this.text.set('');
    void this.patch({ kind: null, type: null, gen: null }).then(() => this.focus('#forms-search'));
  }

  protected open(entry: FormSpecies): void {
    // On a phone the list is gone now; the keyboard continues at the chosen Pokémon.
    void this.patch({ s: entry.slug, f: null }, false).then(() => this.focus('#forms-title'));
  }

  protected back(): void {
    const entry = this.selected();
    const at = this.filtered().findIndex((e) => e === entry);
    // Opened by a link, the entry may lie beyond the first page, or outside the filters.
    this.shown.update((n) => Math.max(n, Math.ceil((at + 1) / PAGE) * PAGE));
    const target = at < 0 ? '#forms-search' : `[data-species="${entry!.slug}"]`;
    // The focus scrolls to the entry; the router's jump to the top would come after it.
    void this.patch({ s: null, f: null }, false, 'manual').then(() => this.focus(target));
  }

  protected pick(form: FormEntry): void {
    void this.patch({ f: form.slug });
  }

  protected showMore(): void {
    const first = this.filtered()[this.shown()];
    this.shown.update((n) => n + PAGE);
    if (first) this.focus(`[data-species="${first.slug}"]`);
  }

  protected async addToTeam(form: FormEntry): Promise<void> {
    if (this.adding() || this.team.full()) return;
    this.adding.set(true);
    const added = await this.team.add(form.slug);
    this.adding.set(false);
    this.toast.show(
      added
        ? {
            title: this.i18n.t('{0} joined your team', [this.name(form)]),
            icon: 'check',
            kind: 'info',
          }
        : {
            title: 'Could not add to your team',
            text: 'Check your connection and try again.',
            icon: 'triangle-alert',
            kind: 'error',
          },
    );
  }

  protected teamFull(): boolean {
    return this.team.full();
  }

  private patch(
    queryParams: Record<string, string | null>,
    replaceUrl = true,
    scroll: 'manual' | 'after-transition' = 'after-transition',
  ): Promise<unknown> {
    return this.router.navigate([], {
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl,
      scroll,
    });
  }

  /** Focus an element of the view that is about to be rendered. */
  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
