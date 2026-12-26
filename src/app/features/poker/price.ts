/** The words of a button that costs or brings Marks: short with a coin, in full for the ears. */
import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Inputs: `text` on the button, `price`, `label` as it is read out, `gain` = Marks to get. */
@Component({
  selector: 'pv-poker-price',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span aria-hidden="true">{{ text() }}</span>
    <span class="coin" [class.gain]="gain()" aria-hidden="true"
      >{{ gain() ? '+' : '' }}{{ price() }}</span
    >
    <span class="sr-only">{{ label() }}</span>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--price-gap, 0.4rem);
      min-width: 0;
    }
    /* A little coin, so a price never looks like a count. */
    .coin {
      display: inline-grid;
      flex: none;
      place-items: center;
      min-width: 1.6em;
      height: 1.6em;
      padding-inline: 0.2em;
      border: 2px solid #b98316;
      border-radius: 999px;
      background: var(--accent-3);
      color: var(--on-accent);
      font-size: min(0.875em, var(--fs-sm));
      font-variant-numeric: tabular-nums;
      font-weight: 800;
      line-height: 1;
    }
    .gain {
      border-color: #1f8f5a;
      background: color-mix(in srgb, var(--success) 80%, #fff);
    }
  `,
})
export class PokerPriceComponent {
  readonly text = input.required<string>();
  readonly price = input.required<number>();
  readonly label = input.required<string>();
  readonly gain = input(false);
}
