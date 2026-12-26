/** The open orders at a glance, one line each. Always beside the nest, for they decide who sits in it. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { BIG } from '../../game/modes/hatchery/order';
import type { HatcheryState } from '../../game/modes/hatchery/types';
import { HatcheryWords, SURE_ICONS } from './hatchery-words';
import { HatcheryService } from './hatchery.service';
import { readyFor } from './needs';

/** Input: `state`. Output: `open` = show the orders. */
@Component({
  selector: 'pv-hatchery-order-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  template: `
    <button type="button" (click)="open.emit()">
      <span class="sr-only">{{ 'Show the orders' | t }}: </span>
      @for (line of lines(); track line.no) {
        <span class="line" [attr.data-sure]="line.sure" [class.ready]="line.isReady">
          <pv-icon [name]="line.isReady ? 'sparkles' : icons[line.sure]" />
          <span class="what">
            @if (line.isBig) {
              <pv-icon name="crown" />
              <span class="sr-only">{{ 'Big order' | t }}: </span>
            }
            {{ line.what }}</span
          >
          <span class="due"
            >{{ line.isReady ? ('Ready!' | t) : line.due }}<span class="sr-only">. </span></span
          >
        </span>
      } @empty {
        <span class="empty">{{ 'No order is open right now.' | t }}</span>
      }
    </button>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    button {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      width: 100%;
      min-height: var(--tap);
      padding: 0 var(--space-2);
      border: 0;
      border-radius: var(--radius-sm);
      background: var(--surface);
      color: var(--text);
      font-size: var(--fs-xs);
      text-align: left;
    }
    .line {
      display: grid;
      grid-template-columns: 1.1rem minmax(0, 1fr) auto;
      align-items: center;
      gap: 0.4rem;
      min-height: 1.375rem;
      line-height: 1.2;
    }
    /* One sentence, not a row of icon, name and week. */
    .empty {
      align-self: center;
      line-height: 1.3;
    }
    .what {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;

      pv-icon {
        color: var(--accent-3);
        vertical-align: -0.12em;
      }
    }
    .due {
      color: var(--text-dim);
    }
    .line > pv-icon {
      font-size: 1rem;
    }
    [data-sure='certain'] > pv-icon {
      color: var(--success);
    }
    [data-sure='luck'] > pv-icon {
      color: var(--accent-3);
    }
    [data-sure='none'] > pv-icon {
      color: #ffb3bd;
    }
    .ready,
    .ready > pv-icon,
    .ready .due {
      color: var(--accent-3);
      font-weight: 700;
    }
  `,
})
export class HatcheryOrderStripComponent {
  private readonly hatchery = inject(HatcheryService);
  private readonly words = inject(HatcheryWords);
  protected readonly icons = SURE_ICONS;

  readonly state = input.required<HatcheryState>();
  readonly open = output<void>();

  protected readonly lines = computed(() => {
    const state = this.state();
    const sure = this.hatchery.orderStates();
    return state.orders.map((order) => ({
      no: order.no,
      isBig: order.kind === BIG,
      isReady: readyFor(state, order).length > 0,
      sure: sure.get(order.no) ?? ('luck' as const),
      what: this.words.order(order),
      due: this.words.dueShort(order, state),
    }));
  });
}
