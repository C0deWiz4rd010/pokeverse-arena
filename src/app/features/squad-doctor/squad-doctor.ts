import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injectable,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  output,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { FORM_INDEX_LOADER } from '../../core/api/form-index';
import { officialArtwork } from '../../core/api/pokeapi-endpoints';
import { SpeciesNamesService } from '../../core/api/species-names';
import { TRAIT_INDEX_LOADER, type Trait } from '../../core/api/trait-index';
import { CollectionService } from '../../core/collection/collection.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { titleCase } from '../../core/ui/format';
import { IconComponent } from '../../core/ui/icon/icon';
import { RadioGroupDirective } from '../../core/ui/radio-group/radio-group';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { StateComponent } from '../../core/ui/state/state';
import { ToastService } from '../../core/ui/toast/toast.service';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import type { PokemonType } from '../../core/utils/type-chart';
import {
  buildPool,
  diagnose,
  suggest,
  type DoctorMember,
  type Finding,
  type Suggestion,
} from '../../game/team/team-doctor';
import { TeamBuilderService } from '../team-builder/team-builder.service';

/** The shared weakness the doctor is showing, for the roster cards to mark. */
export interface DoctorHighlight {
  readonly type: PokemonType;
  readonly uids: readonly string[];
}

/** A line of a suggestion card: what gets better (+) or worse (-). */
interface Line {
  readonly good: boolean;
  readonly text: string;
}

const keyOf = (f: Finding) => (f.kind === 'shared-weakness' ? `weak-${f.type}` : f.kind);

/** What was chosen last: a look at a suggestion's own page and back must not lose it. */
@Injectable({ providedIn: 'root' })
export class DoctorChoices {
  readonly caughtOnly = signal(false);
  readonly evolvedOnly = signal(true);
  readonly legendary = signal(false);
  /** The finding to show suggestions for; null = all of them. */
  readonly finding = signal<string | null>(null);
}

/** Says what the team lacks and offers single swaps that fix it. */
@Component({
  selector: 'pv-squad-doctor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    TranslatePipe,
    RadioGroupDirective,
    SpinnerComponent,
    StateComponent,
    IconComponent,
    TypeBadgeComponent,
  ],
  templateUrl: './squad-doctor.html',
  styleUrl: './squad-doctor.scss',
})
export class SquadDoctorComponent {
  readonly highlight = output<DoctorHighlight | null>();

  protected readonly store = inject(TeamBuilderService);
  private readonly i18n = inject(I18nService);
  private readonly names = inject(SpeciesNamesService);
  private readonly collection = inject(CollectionService);
  private readonly toast = inject(ToastService);
  private readonly loadTraits = inject(TRAIT_INDEX_LOADER);
  private readonly loadForms = inject(FORM_INDEX_LOADER);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly artwork = officialArtwork;

  private readonly traits = signal<readonly Trait[] | null>(null);
  /** Form id → dex number, so a Mega in the team counts as its species. */
  private readonly formSpecies = signal<ReadonlyMap<number, number>>(new Map());
  protected readonly failed = signal(false);
  protected readonly loaded = computed(() => this.traits() !== null);

  protected readonly choices = inject(DoctorChoices);
  protected readonly caughtOnly = this.choices.caughtOnly;
  protected readonly evolvedOnly = this.choices.evolvedOnly;
  protected readonly legendary = this.choices.legendary;
  protected readonly applying = signal(false);
  /** The team right after a swap; the "joined" note stays while it is unchanged. */
  private readonly swapped = signal<{ team: string; name: string; grade: string } | null>(null);

  private readonly members = computed<DoctorMember[]>(() => {
    const rated = this.store.ratedTeam();
    const species = this.formSpecies();
    return this.store.team().map((m, i) => ({
      ...rated[i]!,
      uid: m.uid,
      speciesId: species.get(m.id) ?? m.id,
      stats: [
        m.baseStats.hp,
        m.baseStats.attack,
        m.baseStats.defense,
        m.baseStats['special-attack'],
        m.baseStats['special-defense'],
        m.baseStats.speed,
      ],
    }));
  });

  protected readonly findings = computed(() => diagnose(this.members()));
  /** null = show suggestions for everything. */
  protected readonly focusKey = computed(() => {
    const focused = this.focused();
    return focused && keyOf(focused);
  });
  private readonly focused = computed(
    () => this.findings().find((f) => keyOf(f) === this.choices.finding()) ?? null,
  );

  private readonly pool = computed(() => {
    const traits = this.traits();
    return traits
      ? buildPool(traits, {
          caught: this.caughtOnly() ? this.collection.caught() : null,
          evolvedOnly: this.evolvedOnly(),
          legendary: this.legendary(),
        })
      : [];
  });
  protected readonly poolEmpty = computed(() => this.loaded() && !this.pool().length);
  protected readonly suggestions = computed(() =>
    this.loaded() ? suggest(this.members(), this.pool(), this.focused()) : [],
  );
  protected readonly cards = computed(() => this.suggestions().map((s) => this.card(s)));

  protected readonly joined = computed(() => {
    const swapped = this.swapped();
    return swapped && swapped.team === this.teamKey() ? swapped : null;
  });
  protected readonly grade = computed(() => this.store.rating().grade);

  constructor() {
    this.load();
    effect(() => {
      const f = this.focused();
      const highlight = f?.kind === 'shared-weakness' ? { type: f.type, uids: f.uids } : null;
      untracked(() => this.highlight.emit(highlight));
    });
  }

  protected load(): void {
    this.failed.set(false);
    this.loadTraits().then(
      (traits) => this.traits.set(traits),
      () => this.failed.set(true),
    );
    // Only for forms already in the team; without it they count as their own species.
    this.loadForms().then(
      (list) =>
        this.formSpecies.set(
          new Map(list.flatMap((e) => e.forms.map((f) => [f.id, e.species] as const))),
        ),
      () => undefined,
    );
  }

  protected keyOf = keyOf;

  protected title(f: Finding): string {
    if (f.kind === 'coverage-gap') {
      return this.i18n.t('No super-effective hit against {0}', [this.typeList(f.types)]);
    }
    if (f.kind === 'no-fast') {
      return this.i18n.t('Nobody is fast (best base Speed {0})', [f.best]);
    }
    const params = [f.uids.length, this.store.team().length, this.typeName(f.type)];
    return f.resisted
      ? this.i18n.t('{0} of {1} are weak to {2}', params)
      : this.i18n.t('{0} of {1} are weak to {2}, and nobody resists it', params);
  }

  /** Who a shared weakness is about. */
  protected affected(f: Finding): string {
    return f.kind === 'shared-weakness' ? f.uids.map((uid) => this.memberName(uid)).join(', ') : '';
  }

  protected countLabel(): string {
    return this.i18n.plural(this.cards().length, '{0} suggestion', '{0} suggestions');
  }

  protected async apply(suggestion: Suggestion): Promise<void> {
    if (this.applying() || this.store.pending().length) return;
    this.applying.set(true);
    const name = this.names.name(suggestion.candidate.slug);
    const done = await this.store.swap(suggestion.replaces, suggestion.candidate.slug);
    this.applying.set(false);
    if (!done) {
      this.toast.show({
        title: 'Could not load it. Check your connection.',
        icon: 'triangle-alert',
        kind: 'error',
      });
      return;
    }
    this.swapped.set({ team: this.teamKey(), name, grade: suggestion.change.after.grade });
    this.focus('.joined');
  }

  protected undo(): void {
    if (!this.store.undo()) return;
    this.swapped.set(null);
    this.focus('h2');
  }

  private teamKey(): string {
    return this.store
      .team()
      .map((m) => m.uid)
      .join();
  }

  private memberName(uid: string): string {
    const member = this.store.team().find((m) => m.uid === uid);
    return member ? member.nickname || this.names.name(member.name) : '';
  }

  private typeName(type: PokemonType): string {
    return this.i18n.t(titleCase(type));
  }

  private typeList(types: readonly PokemonType[]): string {
    return types.map((t) => this.typeName(t)).join(', ');
  }

  private card(s: Suggestion) {
    const c = s.change;
    const t = (key: string, ...params: (string | number)[]) => this.i18n.t(key, params);
    const lines: Line[] = [];
    const add = (good: boolean, key: string, types: readonly PokemonType[]) => {
      if (types.length) lines.push({ good, text: t(key, this.typeList(types)) });
    };
    add(true, 'Resists {0}', c.newResists);
    add(true, 'Hits {0} super effectively', c.newHits);
    if (s.fixes.some((f) => f.kind === 'no-fast')) {
      lines.push({ good: true, text: t('Base Speed {0}', s.candidate.stats[5]!) });
    }
    add(false, 'New shared weakness: {0}', c.newSharedWeak);
    for (const type of c.worseSharedWeak) {
      const counts = [c.weaknessAfter[type], c.weaknessBefore[type]] as const;
      lines.push({
        good: false,
        text: t('Now {0} instead of {1} are weak to {2}', ...counts, this.typeName(type)),
      });
    }
    add(false, 'You lose your super-effective hit on {0}', c.lostHits);
    add(false, 'You lose your only resistance to {0}', c.lostResists);

    const numbers = [
      {
        label: t('Grade'),
        value: `${c.before.grade} ${c.before.score} → ${c.after.grade} ${c.after.score}`,
      },
      ...s.fixes.flatMap((f) =>
        f.kind === 'shared-weakness' && c.weaknessAfter[f.type] < c.weaknessBefore[f.type]
          ? [
              {
                label: t('Weak to {0}', this.typeName(f.type)),
                value: `${c.weaknessBefore[f.type]} → ${c.weaknessAfter[f.type]}`,
              },
            ]
          : [],
      ),
      { label: t('Types you hit'), value: `${c.before.offense} → ${c.after.offense} / 18` },
      { label: t('Types you resist'), value: `${c.before.defense} → ${c.after.defense} / 18` },
    ];
    return {
      suggestion: s,
      name: this.names.name(s.candidate.slug),
      replaces: s.replaces ? t('Replaces {0}', this.memberName(s.replaces)) : t('Joins your team'),
      lines,
      numbers,
    };
  }

  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
