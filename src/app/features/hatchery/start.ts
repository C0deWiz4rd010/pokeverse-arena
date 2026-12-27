/**
 * The ways into a run: the open one, a new one, the scored one of today; what the reputation has
 * opened; and the rules in four pictures.
 */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { pickSize } from '../../game/modes/hatchery/start';
import { HatcheryDailyComponent } from './daily';
import { HatcheryEggComponent } from './egg';
import { HatcheryGiftsComponent } from './gifts';
import { HatcheryWords } from './hatchery-words';
import { HatcheryService } from './hatchery.service';
import { isWorthless } from './outlook';

/** Pikachu and Jigglypuff fit each other; Cubone is somebody a client may ask for. */
const [MOTHER, FATHER, CLIENT] = [25, 39, 104];

/** What can be started here: a free run, or the scored one of today. */
export type Trip = 'free' | 'daily';

/**
 * Inputs: `busy` = the run being made, `offline` = the one whose data could not be had, `blocked` =
 * the browser refused. Outputs: `go`, `resume`, `look` = at the last result, `reload`.
 */
@Component({
  selector: 'pv-hatchery-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IconComponent,
    HatcheryDailyComponent,
    HatcheryEggComponent,
    HatcheryGiftsComponent,
  ],
  templateUrl: './start.html',
  styleUrl: './start.scss',
})
export class HatcheryStartComponent {
  protected readonly hatchery = inject(HatcheryService);
  private readonly i18n = inject(I18nService);
  private readonly words = inject(HatcheryWords);
  protected readonly art = [MOTHER, FATHER, CLIENT].map((dex) => spriteUrl(dex));
  protected readonly MOTHER = MOTHER;

  readonly busy = input<Trip | null>(null);
  readonly offline = input<Trip | null>(null);
  readonly blocked = input(false);
  readonly go = output<Trip>();
  readonly resume = output<void>();
  readonly look = output<void>();
  readonly reload = output<void>();

  protected readonly meta = this.hatchery.meta;
  /** A gift of the reputation. The daily run has a card of its own, which always says six. */
  protected readonly isSeven = computed(() => pickSize({ level: this.hatchery.level() }) === 7);
  /** Today's scored run has a card of its own, open or over. */
  private readonly isToday = computed(() => this.hatchery.daily().run !== null);
  protected readonly last = computed(() =>
    this.isToday() ? null : (this.hatchery.over()?.state ?? null),
  );
  /**
   * What finishing an older scored run would bring. Its coins count against the limit of the day on
   * which it is finished, so they may only be promised while that has something left.
   */
  protected readonly prize = computed<'coins' | 'limit' | 'none'>(() => {
    const state = this.hatchery.open()?.state;
    if (state && isWorthless(state)) return 'none';
    return this.hatchery.coinsLeft() > 0 ? 'coins' : 'limit';
  });
  protected readonly open = computed(() => {
    const state = this.hatchery.open()?.state;
    if (!state || this.isToday()) return null;
    return state.phase === 'pick'
      ? this.i18n.t('You were choosing your Pokémon.')
      : `${this.words.week(state)} · ${this.i18n.t('{0} points', [state.points])}`;
  });
}
