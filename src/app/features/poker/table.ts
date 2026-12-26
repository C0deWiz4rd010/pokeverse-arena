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
import { HINTS, type Hint } from './hints';
import { PokerAssets } from './poker-assets';
import { PokerWords } from './poker-words';
import type { Message } from './said';
import { PokerSignComponent, tintOf } from './sign';

/** What the chosen cards would bring, and whether that is enough. */
export interface Result extends HandScore {
  readonly wins: boolean;
}

/** Cards that have just left the hand, at the places they had in the `state` before. */
export interface Gone {
  readonly t: 'play' | 'swap';
  readonly state: PokerState;
  readonly at: readonly number[];
}

/**
 * Inputs: `state` in a round, and the `seed` of its run; `picked` = chosen positions of the hand;
 * `result` of them; `message`; `hint` = what helps now; `score` = the points on screen, which count
 * up behind the save; `burst` = the points of a hand while they are counted, `five` = with five of a
 * kind; `gone` = cards on their way out; `pad` = the player holds a gamepad; `locked` = presses are
 * ignored for a moment. Outputs: `pick` a card, `choose` these cards, `star`, `play`, `swap`,
 * `details`.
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
  readonly five = input(false);
  readonly gone = input<Gone | null>(null);
  readonly hint = input<Hint | null>(null);
  readonly pad = input(false);
  readonly locked = input(false);
  readonly pick = output<number>();
  readonly choose = output<readonly number[]>();
  readonly star = output<void>();
  readonly play = output<void>();
  readonly swap = output<void>();
  readonly details = output<void>();

  private readonly look = computed(() => this.lookOf(this.state()));
  protected readonly groups = computed(() => this.look().groups);
  protected readonly cards = computed(() => this.look().cards);
  /** The cards that leave, each with its place; the order of them is the order of their answer. */
  protected readonly leaving = computed(() => {
    const gone = this.gone();
    if (!gone) return [];
    const { cards } = this.lookOf(gone.state);
    return gone.at.map((i) => ({ ...cards[i]!, column: (i % 4) + 1, row: i < 4 ? 1 : 2 }));
  });
  protected readonly hintText = computed(() => {
    const hint = this.hint();
    return hint && HINTS[hint];
  });

  protected readonly boss = computed(() =>
    bossAt(this.seed(), this.state().deckId, this.state().round),
  );
  protected readonly about = computed(() => this.words.about(this.state(), this.seed()));
  protected readonly target = computed(() => targetOf(this.state().round, this.state().stake));
  /** Percent of the target. */
  protected readonly progress = computed(() => this.shareOf(this.score()));
  /** The same with what the chosen cards would bring. */
  protected readonly outlook = computed(() => {
    const result = this.burst() === null ? this.result() : null;
    return result ? this.shareOf(this.score() + result.points) : 0;
  });
  /** How big the counted hand is, 0 to 1: one that brings the whole target alone is the biggest. */
  protected readonly weight = computed(() => this.shareOf(this.burst() ?? 0) / 100);

  protected readonly canSwap = computed(() => {
    const { swaps, charms } = this.state();
    const n = this.picked().length;
    return swaps > 0 && n > 0 && n <= swapSizeOf(charms, this.boss());
  });

  /** Echo halves the sum of the bonuses, not one of them. */
  protected isHalved({ counted, combo }: HandScore): boolean {
    return counted.reduce((sum, { bonus }) => sum + bonus, 0) > combo;
  }

  private shareOf(points: number): number {
    return Math.min(100, Math.round((points * 100) / this.target()));
  }

  /** The cards of a hand as they are shown, and the groups in it. */
  private lookOf(state: PokerState) {
    const traits = this.traits();
    const ctx = handCtx(state, this.seed());
    const mons = state.hand.map((slot) => traits[state.deck[slot]! - 1]!);
    const groups = letterGroups(mons, ctx, traits);
    const cards = mons.map((mon, i) => {
      const chips = cardChips(mon, ctx, traits);
      return {
        slot: state.hand[i]!,
        mon,
        chips,
        cut: this.words.isCut(mon, ctx.boss),
        label: this.words.card(mon, chips, ctx.boss),
        tags: groups.filter(({ at }) => at.includes(i)),
      };
    });
    return { groups, cards };
  }

  protected isChosen(pick: readonly number[]): boolean {
    return pick.join() === this.picked().join();
  }
}
