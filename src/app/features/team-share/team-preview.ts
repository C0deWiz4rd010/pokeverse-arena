import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { officialArtwork } from '../../core/api/pokeapi-endpoints';
import { MoveNamePipe, SpeciesNamePipe, SpeciesNamesService } from '../../core/api/species-names';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { titleCase } from '../../core/ui/format';
import { IconComponent } from '../../core/ui/icon/icon';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { ToastService } from '../../core/ui/toast/toast.service';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { noteSentence } from '../../game/team/team-import';
import { rateTeam } from '../../game/team/team-rating';
import { lookUp } from '../../game/team/team-set';
import {
  MAX_TEAM,
  TeamBuilderService,
  type CheckedSets,
} from '../team-builder/team-builder.service';
import { TeamUndo } from '../team-builder/team-undo';
import { TeamCrestComponent } from './team-crest';
import type { ReadTeam } from './team-reader';

/**
 * Shows a team from outside and everything about it that will not be taken over. The own team only
 * changes when one of the buttons is pressed.
 */
@Component({
  selector: 'pv-team-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SpeciesNamePipe,
    MoveNamePipe,
    IconComponent,
    SpinnerComponent,
    TypeBadgeComponent,
    TeamCrestComponent,
  ],
  templateUrl: './team-preview.html',
  styleUrl: './team-preview.scss',
})
export class TeamPreviewComponent {
  readonly read = input.required<ReadTeam>();
  /** True when the team was taken over. */
  readonly closed = output<boolean>();

  protected readonly store = inject(TeamBuilderService);
  private readonly undo = inject(TeamUndo);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly names = inject(SpeciesNamesService);

  protected readonly artwork = officialArtwork;
  protected readonly titleCase = titleCase;

  /** Null while the moves and abilities are being compared with the Pokémon. */
  protected readonly checked = signal<CheckedSets | null>(null);
  protected readonly busy = signal(false);

  private readonly sets = computed(() => this.checked()?.sets ?? this.read().team);

  protected readonly members = computed(() =>
    this.sets().map((set) => {
      const { slug, types } = lookUp(this.read().data, set.id) ?? { slug: '', types: [] };
      return { ...set, name: slug, types };
    }),
  );

  protected readonly notes = computed(() =>
    [...this.read().notes, ...(this.checked()?.notes ?? [])].map((note) => {
      const { key, params, translate } = noteSentence(note, this.nameOf(note.member));
      return this.i18n.t(key, params, translate);
    }),
  );

  protected readonly grade = computed(
    () => rateTeam(this.members().map((m) => this.store.rated(m))).grade,
  );

  /** How many can join: those not in the team yet, and only into free places. */
  private readonly fresh = computed(() => this.sets().filter((s) => !this.store.holds(s)).length);
  private readonly used = computed(() => this.store.team().length + this.store.pending().length);
  private readonly free = computed(() => Math.max(0, MAX_TEAM - this.used()));
  protected readonly hasTeam = computed(() => this.used() > 0);
  protected readonly canAdd = computed(() => this.fresh() > 0 && this.free() > 0);
  protected readonly addHint = computed(() => {
    if (!this.fresh()) return this.i18n.t('Already in your team');
    if (!this.free()) return this.i18n.t('Your team is full');
    return this.fresh() > this.free()
      ? this.i18n.t('Only {0} of {1} fit into your team.', [this.free(), this.fresh()])
      : '';
  });

  constructor() {
    let run = 0;
    effect(() => {
      const { team } = this.read();
      const own = ++run;
      this.checked.set(null);
      untracked(() => {
        void this.store.ready
          .then(() => this.store.checkSets(team))
          .then((checked) => {
            if (own !== run) return;
            this.checked.set(checked);
            void this.store.loadMoveInfo(checked.sets.flatMap((s) => s.moves));
          });
      });
    });
  }

  private nameOf(member: number): string {
    const m = this.members()[member];
    return m ? m.nickname || this.names.name(m.name) : '';
  }

  protected async add(): Promise<void> {
    if (this.busy() || !this.checked() || !this.canAdd()) return;
    this.busy.set(true);
    try {
      const { added, waiting } = await this.store.addStored(this.sets());
      this.toast.show({
        title: this.i18n.t('New in your team: {0} Pokémon', [added + waiting]),
        icon: 'check',
        kind: 'info',
      });
      this.closed.emit(true);
    } finally {
      this.busy.set(false);
    }
  }

  protected async replace(): Promise<void> {
    if (this.busy() || !this.checked()) return;
    const yes = await this.confirm.ask({
      title: 'Replace your team?',
      text: 'The new Pokémon take the place of your whole team ({0} of {1}). You can undo this.',
      params: [this.used(), MAX_TEAM],
      confirm: 'Replace my team',
      danger: true,
    });
    if (!yes) return;
    this.busy.set(true);
    try {
      await this.store.replaceStored(this.sets());
      this.undo.offer('Team replaced');
      this.closed.emit(true);
    } finally {
      this.busy.set(false);
    }
  }
}
