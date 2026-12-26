/** Today's one scored run on the start page: its deck and last boss, how it stands, and what it pays. */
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
import { spriteUrl } from '../../core/utils/dex';
import { dailyKey } from '../../game/daily/daily';
import { bossesFor } from '../../game/modes/poker/bosses';
import { dailyCoins } from '../../game/modes/poker/meta';
import { ROUNDS } from '../../game/modes/poker/targets';
import { DAILY_COIN_CAP } from '../../game/modes/rewards';
// Only the clock; the Daybook itself stays out of this chunk.
import { injectCountdown } from '../daybook/countdown';
import { DECK_LOOK } from './deck-look';
import { PokerWords } from './poker-words';
import { PokerService } from './poker.service';

/**
 * Inputs: `dealing` = it is being started; `waiting` = any run is, so nothing can be continued now;
 * `offline` = its cards could not be had. Outputs: `go`, `resume` (also to the result).
 */
@Component({
  selector: 'pv-poker-daily',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PluralPipe, IconComponent],
  templateUrl: './daily.html',
  styleUrl: './daily.scss',
})
export class PokerDailyComponent {
  protected readonly poker = inject(PokerService);
  protected readonly words = inject(PokerWords);

  readonly dealing = input(false);
  readonly waiting = input(false);
  readonly offline = input(false);
  readonly go = output<void>();
  readonly resume = output<void>();

  protected readonly left = injectCountdown();
  protected readonly daily = this.poker.daily;
  protected readonly sprites = computed(() =>
    DECK_LOOK[this.daily().deckId].map((mon) => spriteUrl(mon)),
  );
  /** The hardest one, and the same for everybody. */
  protected readonly boss = computed(() => {
    const { seed, deckId } = this.daily();
    return this.words.boss(bossesFor(seed, deckId).at(-1)!);
  });

  protected readonly cap = DAILY_COIN_CAP;
  /** Other modes have paid today, so the full prize is out of reach: that needs a reason. */
  protected readonly isShared = computed(() => {
    const most = this.poker.coinsLeft();
    return most > 0 && most < dailyCoins(ROUNDS, false);
  });

  constructor() {
    // The page may stay open over midnight, and then the card is another one.
    effect(() => {
      this.left();
      untracked(() => {
        if (dailyKey() !== this.poker.today()) this.poker.refresh();
      });
    });
  }
}
