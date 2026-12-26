/**
 * How hard a free run is. Asked for a deck that was won once, because only then there is a choice:
 * a beginner never sees it.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { RadioGroupDirective } from '../../core/ui/radio-group/radio-group';
import { STAKES } from '../../game/modes/poker/targets';
import type { DeckId } from '../../game/modes/poker/types';
import { PokerDialogComponent } from './dialog';
import { PokerWords } from './poker-words';
import { PokerService } from './poker.service';

/** Input: `deck`. Outputs: `go` = start at this stake, `closed`. */
@Component({
  selector: 'pv-poker-pick-stake',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, RadioGroupDirective, PokerDialogComponent],
  template: `
    <pv-poker-dialog
      [title]="'Deck {0}: pick your stake' | t: [words.deck(deck())]"
      (closed)="closed.emit()"
    >
      <p id="poker-stakes">
        {{ 'Every stake makes one more thing harder. What came before stays.' | t }}
        @if (open() < stakes.length) {
          {{ 'Win at stake {0} to open stake {1}.' | t: [open(), open() + 1] }}
        }
        {{ 'A higher stake brings no coins. It shows how good you are.' | t }}
      </p>
      <div
        pvRadioGroup
        aria-orientation="vertical"
        [attr.aria-label]="'Stake' | t"
        aria-describedby="poker-stakes"
      >
        @for (stake of stakes; track stake) {
          <button
            type="button"
            role="radio"
            [attr.data-stake]="stake"
            [attr.aria-checked]="stake === pick()"
            [attr.tabindex]="stake === pick() ? 0 : -1"
            [disabled]="stake > open()"
            (click)="chosen.set(stake)"
          >
            <span class="sr-only">{{ 'Stake {0}' | t: [stake] }}:&ngsp;</span>
            <b aria-hidden="true">{{ stake }}</b>
            <span>{{ words.stakeText(stake) }}</span>
            @if (stake === fresh()) {
              <em>{{ 'New!' | t }}</em>
            }
            @if (stake > open()) {
              <pv-icon name="shield" />
            } @else if (stake === pick()) {
              <pv-icon name="check" />
            }
          </button>
        }
      </div>
      <button class="btn btn-primary" type="button" foot data-autofocus (click)="go.emit(pick())">
        {{ 'Start at stake {0}' | t: [pick()] }}
      </button>
    </pv-poker-dialog>
  `,
  styleUrl: './pick-stake.scss',
})
export class PokerPickStakeComponent {
  private readonly poker = inject(PokerService);
  private readonly meta = this.poker.meta;
  protected readonly words = inject(PokerWords);

  readonly deck = input.required<DeckId>();
  readonly go = output<number>();
  readonly closed = output<void>();

  protected readonly stakes = STAKES.map((_, i) => i + 1);
  protected readonly open = computed(() => this.meta().stake[this.deck()]);
  /** What the player pressed here. The saves are read again meanwhile, and that must not undo it. */
  protected readonly chosen = signal<number | null>(null);
  protected readonly pick = computed(() =>
    Math.min(this.open(), this.chosen() ?? this.meta().pick[this.deck()]),
  );
  /** The one that the run just won has opened. */
  protected readonly fresh = computed(() =>
    this.poker.state()?.deckId === this.deck() ? this.poker.news().stake : null,
  );

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // The start button has the focus, so on a low screen a high stake would stay out of sight. The
    // new one lies right below the one that was won.
    afterNextRender(() => {
      const last = Math.max(this.pick(), this.fresh() ?? 0);
      const row = host.querySelector(`[data-stake="${last}"]`)!;
      const list = row.closest('.content')!;
      const hidden = row.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom;
      if (hidden > 0) list.scrollTop += hidden + 8;
    });
  }
}
