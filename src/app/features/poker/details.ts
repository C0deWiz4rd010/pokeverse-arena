/** All that has no room on the table: the rules of the bosses, the charms, the cards by their words. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { IconComponent } from '../../core/ui/icon/icon';
import { BOSS_EVERY, bossAt, bossesFor } from '../../game/modes/poker/bosses';
import { ALL_COUNT_FROM, BONUS, countingFeatures } from '../../game/modes/poker/combo';
import { handCtx } from '../../game/modes/poker/reduce';
import { cardChips } from '../../game/modes/poker/score';
import { ROUNDS } from '../../game/modes/poker/targets';
import type { PokerState } from '../../game/modes/poker/types';
import { PokerDialogComponent } from './dialog';
import { PokerAssets } from './poker-assets';
import { PokerWords } from './poker-words';

/**
 * Inputs: `state` and `seed` of the run; `preview` = the sentence about the chosen cards, if any.
 * Outputs: `deck` = look at all cards; `giveUp` (the page asks first); `closed`.
 */
@Component({
  selector: 'pv-poker-details',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, PokerDialogComponent],
  templateUrl: './details.html',
  styleUrl: './details.scss',
})
export class PokerDetailsComponent {
  private readonly traits = inject(PokerAssets).traits;
  private readonly i18n = inject(I18nService);
  protected readonly words = inject(PokerWords);

  readonly state = input.required<PokerState>();
  readonly seed = input.required<string>();
  readonly preview = input<string | null>(null);
  readonly deck = output<void>();
  readonly giveUp = output<void>();
  readonly closed = output<void>();

  protected readonly title = computed(() => this.i18n.t('Round {0} of 15', [this.state().round]));
  private readonly playing = computed(() => this.state().phase === 'play');
  /** Of the round being played. */
  protected readonly boss = computed(() => {
    const { deckId, round } = this.state();
    return this.playing() ? bossAt(this.seed(), deckId, round) : null;
  });
  protected readonly asleep = computed(() => this.words.asleep(this.state(), this.seed()));

  protected readonly bosses = computed(() => {
    const { deckId, cleared } = this.state();
    return bossesFor(this.seed(), deckId).map((id, i) => {
      const round = (i + 1) * BOSS_EVERY;
      return { id, round, beaten: cleared >= round };
    });
  });

  /** What the stake of this run makes harder, with all the lower ones; null at the first. */
  protected readonly harder = computed(() => {
    const { stake } = this.state();
    if (stake < 2) return null;
    return Array.from({ length: stake - 1 }, (_, i) => this.words.stakeText(i + 2));
  });

  /** What 3, 4 and 5 of a kind pay, and whether that counts in this round. */
  protected readonly bonuses = computed(() => {
    const { round } = this.state();
    // In the shop the next round matters.
    const now = countingFeatures(this.playing() ? round : round + 1, this.boss());
    return (Object.keys(BONUS) as (keyof typeof BONUS)[]).map((feature) => ({
      feature,
      name: this.words.feature(feature),
      pay: BONUS[feature],
      counts: now.includes(feature),
    }));
  });
  /** Also in the round in which it changes. */
  protected readonly early = computed(() => {
    const { round } = this.state();
    return (this.playing() ? round : round + 1) <= ALL_COUNT_FROM;
  });
  /** Unused hands and swaps are worth something until the last round, which pays nothing. */
  protected readonly pays = computed(() => this.state().round < ROUNDS);

  /** The cards of the hand with their full names and all their words. */
  protected readonly hand = computed(() => {
    const state = this.state();
    if (!this.playing()) return [];
    const ctx = handCtx(state, this.seed());
    return state.hand.map((slot) => {
      const mon = this.traits()[state.deck[slot]! - 1]!;
      return { slot, text: this.words.card(mon, cardChips(mon, ctx, this.traits()), ctx.boss) };
    });
  });
  protected readonly last = computed(() => {
    const { last } = this.state();
    if (!last) return null;
    return {
      names: last.ids.map((id) => this.words.species(id)).join(', '),
      points: this.words.points(last.points),
    };
  });
}
