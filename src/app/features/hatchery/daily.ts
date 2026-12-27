/** Today's one scored run on the start page: what it is, how it stands, and what it pays. */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  untracked,
} from '@angular/core';
import { PluralPipe } from '../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { dailyKey } from '../../game/daily/daily';
import { DAILY_WEEKS } from '../../game/modes/hatchery/daily';
import { MOST_COINS, stars } from '../../game/modes/hatchery/score';
import { DAILY_COIN_CAP } from '../../game/modes/rewards';
// Only the clock; the Daybook itself stays out of this chunk.
import { injectCountdown } from '../daybook/countdown';
import { HatcheryWords } from './hatchery-words';
import { HatcheryService } from './hatchery.service';

/**
 * Inputs: `making` = it is being started; `waiting` = any run is, so nothing can be continued now;
 * `offline` = its data could not be had. Outputs: `go`, `resume` (also to the result).
 */
@Component({
  selector: 'pv-hatchery-daily',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PluralPipe, IconComponent],
  templateUrl: './daily.html',
  styleUrl: './daily.scss',
})
export class HatcheryDailyComponent {
  protected readonly hatchery = inject(HatcheryService);
  protected readonly words = inject(HatcheryWords);

  readonly making = input(false);
  readonly waiting = input(false);
  readonly offline = input(false);
  readonly go = output<void>();
  readonly resume = output<void>();

  protected readonly left = injectCountdown();
  protected readonly daily = this.hatchery.daily;
  protected readonly stars = computed(() => stars(this.daily().points, DAILY_WEEKS));
  protected readonly starRow = computed(() => '★'.repeat(this.stars()).padEnd(3, '☆'));

  protected readonly cap = DAILY_COIN_CAP;
  /** Other modes have paid today, so the full prize is out of reach: that needs a reason. */
  protected readonly isShared = computed(() => {
    const most = this.hatchery.coinsLeft();
    return most > 0 && most < MOST_COINS;
  });

  constructor() {
    // The page may stay open over midnight, and then the card is another one.
    effect(() => {
      this.left();
      untracked(() => {
        if (dailyKey() !== this.hatchery.today()) this.hatchery.refresh();
      });
    });
  }
}
