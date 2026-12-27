/** After the closing day: points, stars, what the run was good for, and who was handed over. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { PayoutLineComponent } from '../../core/ui/payout-line/payout-line';
import type { IconName } from '../../core/ui/icon/icons.data';
import { spriteUrl } from '../../core/utils/dex';
import { BIG } from '../../game/modes/hatchery/order';
import { hasBig, starPoints, stars } from '../../game/modes/hatchery/score';
import type { HatcheryState } from '../../game/modes/hatchery/types';
import { HatcheryWords, UNSAVED } from './hatchery-words';
import { HatcheryService } from './hatchery.service';

interface Fact {
  readonly icon: IconName;
  readonly text: string;
}

/** Inputs: `state`; `daily` = it was the scored run of a day. Outputs: `again`, `back`. */
@Component({
  selector: 'pv-hatchery-end',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, PayoutLineComponent],
  templateUrl: './end.html',
  styleUrl: './end.scss',
})
export class HatcheryEndComponent {
  protected readonly hatchery = inject(HatcheryService);
  private readonly words = inject(HatcheryWords);
  private readonly i18n = inject(I18nService);

  readonly state = input.required<HatcheryState>();
  readonly daily = input(false);
  readonly again = output<void>();
  readonly back = output<void>();

  protected readonly count = computed(() => stars(this.state().points, this.state().weeks));
  protected readonly stars = computed(() => [1, 2, 3].map((n) => n <= this.count()));
  protected readonly next = computed(() => {
    const { points, weeks } = this.state();
    return starPoints(weeks).find((min) => min > points) ?? null;
  });

  protected readonly unpaid = computed(() => (this.daily() ? this.words.unpaid(this.state()) : ''));

  /** Only what is true and saved: a run the browser did not record promises nothing. */
  protected readonly facts = computed<readonly Fact[]>(() => {
    const state = this.state();
    const meta = this.hatchery.meta();
    const isSaved = meta.settled === this.hatchery.run()?.seed;
    const { chain, dex } = state.born;
    const facts: (Fact | false)[] = [
      this.hatchery.isUnsaved() && { icon: 'triangle-alert', text: this.i18n.t(UNSAVED) },
      isSaved &&
        state.closed &&
        state.points > 0 &&
        state.points === meta.best && {
          icon: 'trophy',
          text: this.i18n.t('This is your best run!'),
        },
      hasBig(state) && { icon: 'crown', text: this.i18n.t('You have done the big order!') },
      isSaved &&
        state.closed && {
          icon: 'star',
          text: this.i18n.t('Your reputation from all runs: {0} points.', [meta.points]),
        },
      !state.closed && {
        icon: 'info',
        text: this.i18n.t('The points of this run do not count for your reputation.'),
      },
      chain > 0 && {
        icon: 'dna',
        text: this.i18n.t('Longest chain in this run: {0}', [chain]),
      },
      // Also when nobody has inherited a move.
      dex.length > 0 &&
        this.hatchery.isCollected() && {
          icon: 'egg',
          text: this.i18n.t('Everybody who hatched here is in your collection.'),
        },
      state.closed &&
        state.money > 0 && {
          icon: 'info',
          text: this.i18n.t('{0} Taler are left. They stay here and never become coins.', [
            state.money,
          ]),
        },
    ];
    return facts.filter((fact) => fact !== false);
  });

  protected readonly given = computed(() =>
    this.state().delivered.map(({ order, animal, points }) => ({
      no: order.no,
      points,
      isBig: order.kind === BIG,
      sprite: spriteUrl(animal.dex, animal.shiny),
      text: this.words.order(order),
    })),
  );
}
