import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PluralPipe } from '../../i18n/i18n.pipes';
import { TranslatePipe } from '../../i18n/translate.pipe';
import { missingCoins, type Payout } from '../../modes/payout';

/**
 * The coins of a daily run just settled, for the result page of every mode. When the daily limit
 * cut them, or the browser refused to save them, it says so, and with nothing granted only that.
 * Nothing at all without a payout (free runs, after a reload) or when the run earned none.
 */
@Component({
  selector: 'pv-payout-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PluralPipe],
  template: `
    @if (payout(); as p) {
      @if (p.granted) {
        <p class="coins">{{ p.granted | tn: '+{0} coin' : '+{0} coins' }}</p>
      }
      @for (why of missing(); track why) {
        <p class="limit">{{ why | t }}</p>
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      justify-items: center;
      gap: var(--space-2);
      text-align: center;
    }
    :host:empty {
      display: none;
    }
    p {
      margin: 0;
      font-size: var(--fs-sm);
    }
    .coins {
      padding: 0.3rem 0.75rem;
      border: 1px solid var(--glass-border);
      border-radius: 999px;
      background: var(--surface);
      font-variant-numeric: tabular-nums;
    }
    .limit {
      color: var(--text-dim);
    }
  `,
})
export class PayoutLineComponent {
  /** `RunCourse.payout`. */
  readonly payout = input.required<Payout | null>();

  protected readonly missing = computed(() => {
    const payout = this.payout();
    return payout ? missingCoins(payout) : [];
  });
}
