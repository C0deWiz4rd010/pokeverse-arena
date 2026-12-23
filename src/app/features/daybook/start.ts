/** The cover of today's page, with the record of the last days next to it. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nFormat } from '../../core/i18n/i18n-format';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { pointsOf } from '../../game/modes/daybook/meta';
import { PUZZLES, stars } from '../../game/modes/daybook/score';
import type { DaybookMeta } from '../../game/modes/daybook/types';
import { injectCountdown } from './countdown';
import { daySentence, recordDays, starText } from './days';
import { PUZZLE_TITLES } from './progress';

/**
 * Inputs: `today` (day key) and its page `number`; `meta` = history for the day marks and stats;
 * `streak` = the one to show; `resumePuzzle` = 1–4 while today's page runs; `staleDay` = an older
 * unfinished page; `done` = today is filled; `hasResult` = its run is still stored; `blocked` =
 * the page could not be booked or saved (offer a reload).
 * Outputs: `start` (start or restart today's page; the shell confirms closing an old one),
 * `resume` (the stored page: today's or the old one), `practise` (random), `archive`, `reload`.
 */
@Component({
  selector: 'pv-daybook-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  templateUrl: './start.html',
  styleUrl: './start.scss',
})
export class DaybookStartComponent {
  private readonly i18n = inject(I18nService);
  private readonly format = inject(I18nFormat);

  readonly today = input.required<string>();
  readonly number = input.required<number>();
  readonly meta = input.required<DaybookMeta>();
  readonly streak = input(0);
  readonly resumePuzzle = input<number | null>(null);
  readonly staleDay = input<string | null>(null);
  readonly done = input(false);
  readonly hasResult = input(false);
  readonly blocked = input(false);
  readonly start = output<void>();
  readonly resume = output<void>();
  readonly practise = output<void>();
  readonly archive = output<void>();
  readonly reload = output<void>();

  protected readonly left = injectCountdown();
  protected readonly titles = PUZZLES.map((kind) => PUZZLE_TITLES[kind]);

  protected readonly date = computed(() =>
    this.format.date(this.today(), { weekday: 'long', day: 'numeric', month: 'long' }),
  );
  protected readonly todayResult = computed(() => {
    const entry = this.meta().history.find((e) => e.day === this.today());
    if (!entry) return null;
    const points = pointsOf(entry);
    return { points, stars: stars(points), text: starText(stars(points)) };
  });
  protected readonly days = computed(() =>
    recordDays(this.meta().history, this.today()).map((mark) => {
      const [key, params] = daySentence(mark, this.format.date(mark.day));
      return {
        ...mark,
        today: mark.day === this.today(),
        label: this.i18n.t(key, params),
        num: Number(mark.day.slice(8)),
      };
    }),
  );
}
