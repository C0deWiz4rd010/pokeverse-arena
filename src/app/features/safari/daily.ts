/** Today's one scored run on the travel board: where it goes, how it stands, and when the next comes. */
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
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { dailyKey } from '../../game/daily/daily';
import { stars } from '../../game/modes/safari/score';
// Only the clock; the Daybook itself stays out of this chunk.
import { injectCountdown } from '../daybook/countdown';
import { REGION_LOOK } from './region-look';
import { SafariWords } from './safari-words';
import { SafariService } from './safari.service';
import { SafariStandingComponent } from './standing';

/**
 * Inputs: `packing` = its data are being fetched; `waiting` = those of another run, so nothing can
 * be continued now; `lost` = they could not be had. Outputs: `go`, `resume` (also to the result).
 */
@Component({
  selector: 'pv-safari-daily',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, SafariStandingComponent],
  templateUrl: './daily.html',
  styleUrl: './daily.scss',
})
export class SafariDailyComponent {
  private readonly safari = inject(SafariService);
  private readonly words = inject(SafariWords);

  readonly packing = input(false);
  readonly waiting = input(false);
  readonly lost = input(false);
  readonly go = output<void>();
  readonly resume = output<void>();

  protected readonly left = injectCountdown();
  protected readonly daily = this.safari.daily;
  protected readonly region = computed(() => this.words.region(this.daily().region));
  protected readonly look = computed(() => {
    const [mon, sky] = REGION_LOOK[this.daily().region];
    return { sprite: spriteUrl(mon), sky };
  });
  protected readonly stars = computed(() => stars(this.daily().points));
  protected readonly starRow = computed(() => '★'.repeat(this.stars()).padEnd(3, '☆'));
  /** How the last throw ended: a reload during it must not hide that. */
  protected readonly last = computed(() => {
    const { run } = this.daily();
    // The names of the Pokémon come with the traits.
    return run && this.safari.traits().length ? this.words.thrown(run) : null;
  });

  constructor() {
    // The page may stay open over midnight, and then the card is another one.
    effect(() => {
      this.left();
      untracked(() => {
        if (dailyKey() !== this.safari.today()) this.safari.refresh();
      });
    });
  }
}
