/** The table: eight cards, the groups in them, and what the chosen ones would bring. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LocaleNumberPipe, PluralPipe } from '../../core/i18n/i18n.pipes';
import { IconComponent } from '../../core/ui/icon/icon';
import { ShortcutsService } from '../../core/ui/keyboard';
import { bossAt } from '../../game/modes/poker/bosses';
import { swapSizeOf } from '../../game/modes/poker/deck';
import { handCtx } from '../../game/modes/poker/reduce';
import { cardChips } from '../../game/modes/poker/score';
import { targetOf } from '../../game/modes/poker/targets';
import type { HandScore, PokerState } from '../../game/modes/poker/types';
import { letterGroups } from './groups';
import { PokerCardComponent } from './hand-card';
import { PokerAssets } from './poker-assets';
import { PokerWords } from './poker-words';
import type { Message } from './said';
import { PokerSignComponent, tintOf } from './sign';

/** What the chosen cards would bring, and whether that is enough. */
export interface Result extends HandScore {
  readonly wins: boolean;
}

/**
 * Inputs: `state` in a round, and the `seed` of its run; `picked` = chosen positions of the hand;
 * `result` of them; `message`; `score` = the points on screen, which count up behind the save; `burst` = the points
 * of a hand while they are counted; `locked` = presses are ignored for a moment. Outputs: `pick` a
 * card, `choose` these cards, `star`, `play`, `swap`, `details`.
 */
@Component({
  selector: 'pv-poker-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    LocaleNumberPipe,
    PluralPipe,
    IconComponent,
    PokerCardComponent,
    PokerSignComponent,
  ],
  templateUrl: './table.html',
  styleUrl: './table.scss',
})
export class PokerTableComponent {
  private readonly traits = inject(PokerAssets).traits;
  protected readonly words = inject(PokerWords);
  protected readonly keys = inject(ShortcutsService).enabled;
  protected readonly tint = tintOf;

  readonly state = input.required<PokerState>();
  readonly seed = input.required<string>();
  readonly picked = input.required<readonly number[]>();
  readonly result = input<Result | null>(null);
  readonly message = input<Message | null>(null);
  readonly score = input.required<number>();
  readonly burst = input<number | null>(null);
  readonly locked = input(false);
  readonly pick = output<number>();
  readonly choose = output<readonly number[]>();
  readonly star = output<void>();
  readonly play = output<void>();
  readonly swap = output<void>();
  readonly details = output<void>();

  private readonly ctx = computed(() => handCtx(this.state(), this.seed()));
  private readonly mons = computed(() => {
    const { hand, deck } = this.state();
    return hand.map((slot) => this.traits()[deck[slot]! - 1]!);
  });
  protected readonly groups = computed(() => letterGroups(this.mons(), this.ctx(), this.traits()));
  protected readonly cards = computed(() =>
    this.mons().map((mon, i) => {
      const chips = cardChips(mon, this.ctx(), this.traits());
      return {
        slot: this.state().hand[i]!,
        mon,
        chips,
        cut: this.words.isCut(mon, this.boss()),
        label: this.words.card(mon, chips, this.boss()),
        tags: this.groups().filter(({ at }) => at.includes(i)),
      };
    }),
  );

  protected readonly boss = computed(() =>
    bossAt(this.seed(), this.state().deckId, this.state().round),
  );
  protected readonly about = computed(() => this.words.about(this.state(), this.seed()));
  protected readonly target = computed(() => targetOf(this.state().round, this.state().stake));
  /** Percent of the target. */
  protected readonly progress = computed(() =>
    Math.min(100, Math.round((this.score() * 100) / this.target())),
  );

  protected readonly canSwap = computed(() => {
    const { swaps, charms } = this.state();
    const n = this.picked().length;
    return swaps > 0 && n > 0 && n <= swapSizeOf(charms, this.boss());
  });

  protected isChosen(pick: readonly number[]): boolean {
    return pick.join() === this.picked().join();
  }
}
