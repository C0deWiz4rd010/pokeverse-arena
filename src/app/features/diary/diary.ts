import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DEX_INDEX_LOADER } from '../../core/api/dex-index';
import { SpeciesNamePipe } from '../../core/api/species-names';
import {
  LocaleDatePipe,
  LocaleNumberPipe,
  LocalePercentPipe,
  PluralPipe,
} from '../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { SaveService } from '../../core/storage/save.service';
import { IconComponent } from '../../core/ui/icon/icon';
import type { IconName } from '../../core/ui/icon/icons.data';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { StateComponent } from '../../core/ui/state/state';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { spriteUrl } from '../../core/utils/dex';
import { dailyKey } from '../../game/daily/daily';
import { BATTLE_MODES, type Activity, type BattleMode } from '../../game/progress/events';
import { bestPartner, toughType, typeOutlook } from '../../game/progress/insight';
import { JOURNAL_KEY, dayStat, totals, type Tally } from '../../game/progress/journal';
import { SPECIES_KEY } from '../../game/progress/species';
import { readJournal, readSpecies } from '../../game/progress/store';

/** How the diary shows each mode (English source text). */
export const DIARY_MODES: Readonly<Record<BattleMode, { label: string; icon: IconName }>> = {
  quick: { label: 'Quick battle', icon: 'swords' },
  daily: { label: 'Daily Challenge', icon: 'flame' },
  arena: { label: 'Arena', icon: 'castle' },
  gauntlet: { label: 'Champion Gauntlet', icon: 'crown' },
  tournament: { label: 'Tournaments', icon: 'trophy' },
  spire: { label: 'Ascension Spire', icon: 'mountain' },
  odyssey: { label: 'Odyssey', icon: 'map-pin' },
  adventure: { label: 'Adventure', icon: 'scroll-text' },
};

/** How the diary shows what else was done today (English source text). */
export const DIARY_ACTIVITIES: Readonly<Record<Activity, { label: string; icon: IconName }>> = {
  daybook: { label: 'Daybook', icon: 'notebook-pen' },
  contest: { label: 'Contest', icon: 'sparkles' },
  'type-train': { label: 'Type training', icon: 'target' },
  safari: { label: 'Safari Expedition', icon: 'tree-palm' },
  poker: { label: 'Dex Poker', icon: 'copy' },
  hatchery: { label: 'Hatchery', icon: 'egg' },
  rift: { label: 'Rift Hunter', icon: 'sword' },
};

/** Whole percent as a fraction, rounded down: 100 % means that every battle was won. */
const rate = ({ n, w }: Tally) => (n ? Math.floor((w * 100) / n) / 100 : 0);

/** The battle diary: battles and wins since counting began, what they show, and the last ones. */
@Component({
  selector: 'pv-diary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    TranslatePipe,
    LocaleDatePipe,
    LocaleNumberPipe,
    LocalePercentPipe,
    PluralPipe,
    SpeciesNamePipe,
    PageHeaderComponent,
    StateComponent,
    TypeBadgeComponent,
    IconComponent,
  ],
  templateUrl: './diary.html',
  styleUrl: './diary.scss',
  host: { '(document:visibilitychange)': 'refreshDay()', '(window:focus)': 'refreshDay()' },
})
export class DiaryComponent {
  private readonly save = inject(SaveService);
  private readonly router = inject(Router);
  private readonly loadDexIndex = inject(DEX_INDEX_LOADER);

  protected readonly journal = signal(readJournal(this.save));
  private readonly species = signal(readSpecies(this.save));
  protected readonly partner = computed(() => bestPartner(this.species()));
  protected readonly tough = computed(() => toughType(this.journal()));
  protected readonly outlook = computed(() => typeOutlook(this.journal()));
  /** The UTC day; an app left open past midnight shows the new one when the player returns. */
  private readonly day = signal(dailyKey());
  /** What was done today, or null when nothing was counted yet. */
  protected readonly today = computed(() => {
    const { n, c, acts } = dayStat(this.journal(), this.day());
    return n || c || acts.length ? { n, c, acts: acts.map((id) => DIARY_ACTIVITIES[id]) } : null;
  });
  protected readonly total = computed(() => totals(this.journal()));
  protected readonly winRate = computed(() => rate(this.total()));
  protected readonly modes = computed(() =>
    BATTLE_MODES.flatMap((id) => {
      const tally = this.journal().modes[id];
      return tally ? [{ id, ...DIARY_MODES[id], ...tally, rate: rate(tally) }] : [];
    }),
  );

  protected readonly recent = computed(() =>
    this.journal().recent.map((battle) => ({
      ...battle,
      mode: DIARY_MODES[battle.m].label,
      sides: [battle.used, battle.foes],
    })),
  );
  protected readonly spriteUrl = spriteUrl;
  /** Species names in English, by dex number - 1; a picture says its number until they arrive. */
  protected readonly names = signal<readonly string[]>([]);
  private namesAsked = false;

  constructor() {
    effect(() => {
      if (this.recent().length || this.partner()) untracked(() => this.loadNames());
    });
    // A battle fought in another tab shows up here at once.
    const destroyRef = inject(DestroyRef);
    this.save.onExternalChange(
      JOURNAL_KEY,
      () => {
        this.refreshDay();
        this.journal.set(readJournal(this.save));
      },
      destroyRef,
    );
    this.save.onExternalChange(
      SPECIES_KEY,
      () => this.species.set(readSpecies(this.save)),
      destroyRef,
    );
  }

  protected refreshDay(): void {
    this.day.set(dailyKey());
  }

  private loadNames(): void {
    if (this.namesAsked) return;
    this.namesAsked = true;
    this.loadDexIndex().then(
      (index) => this.names.set(index.map((entry) => entry.name)),
      () => undefined, // offline on a first visit: the numbers stay
    );
  }

  protected startBattle(): void {
    void this.router.navigateByUrl('/battle');
  }
}
