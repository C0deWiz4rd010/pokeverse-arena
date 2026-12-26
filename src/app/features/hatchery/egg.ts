/** An egg with spots in the colour of who is inside. Only for the eyes: the words stand beside it. */
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
// Only the colours of the species; Dex Poker itself stays out of this chunk.
import { PAINT } from '../poker/sign';
import { HatcheryAssets } from './hatchery-assets';

/** Inputs: `dex` = the line; `near` = it hatches at the end of this week, so it has a crack. */
@Component({
  selector: 'pv-hatchery-egg',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[style.--tint]': 'tint()' },
  template: `
    <svg viewBox="0 0 32 38">
      <path
        class="shell"
        d="M16 1.5C8.5 1.5 2.5 13 2.5 22.5 2.5 31 8.5 36.5 16 36.5S29.5 31 29.5 22.5C29.5 13 23.5 1.5 16 1.5Z"
      />
      <circle class="spot" cx="10.5" cy="14" r="3" />
      <circle class="spot" cx="21.5" cy="19.5" r="4" />
      <circle class="spot" cx="11" cy="27" r="3.6" />
      <circle class="spot" cx="20.5" cy="30" r="2" />
      @if (near()) {
        <path class="crack" d="m5.5 12.5 4 3 3.5-4 4 4.5 3.5-4 3 3.5 3.5-2" />
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-grid;
      flex: none;
      width: var(--egg, 2rem);
    }
    svg {
      display: block;
      width: 100%;
      overflow: visible;
    }
    .shell {
      fill: #f7f1de;
      stroke: color-mix(in srgb, var(--tint) 60%, #5b4a35);
      stroke-width: 1.5;
    }
    .spot {
      fill: color-mix(in srgb, var(--tint) 80%, #fff);
    }
    .crack {
      fill: none;
      stroke: #4a3a2a;
      stroke-width: 1.6;
      stroke-linejoin: round;
      stroke-linecap: round;
    }
  `,
})
export class HatcheryEggComponent {
  private readonly traits = inject(HatcheryAssets).traits;
  readonly dex = input.required<number>();
  readonly near = input(false);

  protected readonly tint = computed(
    () => PAINT[this.traits()[this.dex() - 1]?.color ?? ''] ?? '#6ccf6a',
  );
}
