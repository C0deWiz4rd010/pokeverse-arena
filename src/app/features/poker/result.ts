/** How a run ended: the rounds, the last hand, the best one, and what the rounds have opened. */
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LocaleNumberPipe, PluralPipe } from '../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { PayoutLineComponent } from '../../core/ui/payout-line/payout-line';
import { BOSS_EVERY, bossAt } from '../../game/modes/poker/bosses';
import { openDecks } from '../../game/modes/poker/decks';
import { ROUNDS, targetOf } from '../../game/modes/poker/targets';
import type { PokerState } from '../../game/modes/poker/types';
import { PokerCardComponent } from './hand-card';
import { HINTS, type Hint } from './hints';
import { PokerAssets } from './poker-assets';
import { PokerWords } from './poker-words';
import { PokerService } from './poker.service';

/**
 * Inputs: `state` of a run that is over, and its `seed`; `hint` = what would have helped. Outputs:
 * `again` (same deck), `back`.
 */
@Component({
  selector: 'pv-poker-result',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    PluralPipe,
    LocaleNumberPipe,
    IconComponent,
    RouterLink,
    PayoutLineComponent,
    PokerCardComponent,
  ],
  templateUrl: './result.html',
  styleUrl: './result.scss',
})
export class PokerResultComponent {
  protected readonly words = inject(PokerWords);
  protected readonly poker = inject(PokerService);
  protected readonly news = this.poker.news;
  private readonly traits = inject(PokerAssets).traits;

  readonly state = input.required<PokerState>();
  readonly seed = input.required<string>();
  readonly hint = input<Hint | null>(null);
  readonly again = output<void>();
  readonly back = output<void>();

  protected readonly hints = HINTS;
  protected readonly isDaily = computed(() => this.poker.run()?.day !== undefined);
  protected readonly unpaid = computed(() =>
    this.isDaily() ? this.words.unpaid(this.state()) : '',
  );
  /** The deck of the day may be one that the player has not opened yet. */
  protected readonly canRepeat = computed(() =>
    openDecks(this.poker.meta().rounds).includes(this.state().deckId),
  );
  protected readonly rounds = computed(() =>
    Array.from({ length: ROUNDS }, (_, i) => ({
      n: i + 1,
      won: i < this.state().cleared,
      boss: (i + 1) % BOSS_EVERY === 0,
    })),
  );
  /** The boss that stopped the run; one given up was not lost to anybody. */
  protected readonly lostTo = computed(() => {
    const { won, quit, deckId, round } = this.state();
    return won || quit ? null : bossAt(this.seed(), deckId, round);
  });
  protected readonly missing = computed(() => {
    const { won, quit, round, stake, score } = this.state();
    return won || quit ? 0 : Math.max(0, targetOf(round, stake) - score);
  });
  protected readonly last = computed(() => {
    const { last } = this.state();
    return last && { points: last.points, mons: last.ids.map((id) => this.traits()[id - 1]!) };
  });
}
