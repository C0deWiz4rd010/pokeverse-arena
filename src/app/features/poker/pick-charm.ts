/** Five charms are the most: a new one needs the place of an old one, which helps to pay. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { charmPrice, charmValue } from '../../game/modes/poker/shop';
import type { PokerState } from '../../game/modes/poker/types';
import { PokerDialogComponent } from './dialog';
import { PokerWords } from './poker-words';

/** Inputs: `state` in the shop; `i` = the charm on offer. Outputs: `over` = the old one, `closed`. */
@Component({
  selector: 'pv-poker-pick-charm',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PokerDialogComponent],
  template: `
    <pv-poker-dialog
      [title]="'Which charm shall go for {0}?' | t: [words.charm(offer())]"
      (closed)="closed.emit()"
    >
      <p>{{ 'You can own 5 charms. The old one pays a part of the price.' | t }}</p>
      <ul>
        @for (old of charms(); track old.id) {
          <li>
            <button
              type="button"
              class="btn"
              [attr.aria-disabled]="old.price > state().money || null"
              (click)="old.price <= state().money && over.emit(old.i)"
            >
              <strong>{{ words.charm(old.id) }}</strong>
              <span>{{ words.charmText(old.id) }}</span>
              <em>{{ old.pay }}</em>
            </button>
          </li>
        }
      </ul>
    </pv-poker-dialog>
  `,
  styles: `
    p {
      margin: 0 0 var(--space-2);
      color: var(--text-dim);
      font-size: var(--fs-sm);
    }
    ul {
      display: grid;
      gap: var(--space-2);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .btn {
      display: grid;
      justify-content: stretch;
      gap: 0.2rem;
      width: 100%;
      min-height: var(--tap);
      line-height: 1.3;
      text-align: left;
    }
    span {
      font-size: var(--fs-sm);
    }
    em {
      color: var(--accent-3);
      font-size: var(--fs-sm);
      font-style: normal;
      font-weight: 700;
    }
  `,
})
export class PokerPickCharmComponent {
  private readonly i18n = inject(I18nService);
  protected readonly words = inject(PokerWords);

  readonly state = input.required<PokerState>();
  readonly i = input.required<number>();
  readonly over = output<number>();
  readonly closed = output<void>();

  protected readonly offer = computed(() => this.state().shop!.charms[this.i()]!);
  protected readonly charms = computed(() => {
    const { charms, stake, money } = this.state();
    const full = charmPrice(this.offer(), stake);
    return charms.map((id, i) => {
      const price = full - charmValue(id, stake);
      return { id, i, price, pay: this.payText(price, money) };
    });
  });

  /** What is left to pay; a dear old charm may even bring some Marks. */
  private payText(price: number, money: number): string {
    if (price > money) {
      return this.i18n.plural(
        price,
        'That costs {0} Mark, and you have {1}.',
        'That costs {0} Marks, and you have {1}.',
        [price, money],
      );
    }
    return price < 0
      ? this.i18n.plural(-price, 'You get {0} Mark back.', 'You get {0} Marks back.')
      : this.i18n.plural(price, 'You pay {0} Mark.', 'You pay {0} Marks.');
  }
}
