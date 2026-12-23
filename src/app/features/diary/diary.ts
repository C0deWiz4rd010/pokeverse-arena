import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { LocaleDatePipe, LocaleNumberPipe, LocalePercentPipe } from '../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { SaveService } from '../../core/storage/save.service';
import { IconComponent } from '../../core/ui/icon/icon';
import type { IconName } from '../../core/ui/icon/icons.data';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { StateComponent } from '../../core/ui/state/state';
import { BATTLE_MODES, type BattleMode } from '../../game/progress/events';
import { JOURNAL_KEY, totals, type Tally } from '../../game/progress/journal';
import { readJournal } from '../../game/progress/store';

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

/** Whole percent as a fraction, rounded down: 100 % means that every battle was won. */
const rate = ({ n, w }: Tally) => (n ? Math.floor((w * 100) / n) / 100 : 0);

/** The battle diary: how many battles were fought and won since counting began, mode by mode. */
@Component({
  selector: 'pv-diary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    LocaleDatePipe,
    LocaleNumberPipe,
    LocalePercentPipe,
    PageHeaderComponent,
    StateComponent,
    IconComponent,
  ],
  templateUrl: './diary.html',
  styleUrl: './diary.scss',
})
export class DiaryComponent {
  private readonly save = inject(SaveService);
  private readonly router = inject(Router);

  protected readonly journal = signal(readJournal(this.save));
  protected readonly total = computed(() => totals(this.journal()));
  protected readonly winRate = computed(() => rate(this.total()));
  protected readonly modes = computed(() =>
    BATTLE_MODES.flatMap((id) => {
      const tally = this.journal().modes[id];
      return tally ? [{ id, ...DIARY_MODES[id], ...tally, rate: rate(tally) }] : [];
    }),
  );

  constructor() {
    // A battle fought in another tab shows up here at once.
    this.save.onExternalChange(
      JOURNAL_KEY,
      () => this.journal.set(readJournal(this.save)),
      inject(DestroyRef),
    );
  }

  protected startBattle(): void {
    void this.router.navigateByUrl('/battle');
  }
}
