import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { STATUS_INFO, type StatusCondition } from '../../../game/engine';
import { TranslatePipe } from '../../i18n/translate.pipe';

/**
 * Status colours light enough to need dark ink: burn #f1683a, paralysis #e0c000,
 * sleep #8a8a99 and freeze #5fc7e6 all reach ≥ 5.5:1 with #0b0a1f, but only 2.3–4.2:1
 * with white. Poison and toxic are dark, so they keep white text (≥ 5.5:1).
 */
const DARK_INK: ReadonlySet<StatusCondition> = new Set(['burn', 'paralysis', 'sleep', 'freeze']);

/**
 * A small coloured tag for a Pokémon's non-volatile status (BRN, PAR, …). The short tag
 * is translated and hidden from screen readers, which hear the full translated label.
 */
@Component({
  selector: 'pv-status-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    @if (info(); as i) {
      <span class="status" [class.ink]="darkInk()" [style.--c]="i.color" [title]="i.label | t">
        <span aria-hidden="true">{{ i.tag | t }}</span>
        <span class="sr-only">{{ i.label | t }}</span>
      </span>
    }
  `,
  styles: [
    `
      .status {
        display: inline-flex;
        align-items: center;
        padding: 0.08rem 0.42rem;
        border-radius: 6px;
        font-size: var(--fs-xs, 0.75rem);
        line-height: 1.2;
        font-weight: 800;
        letter-spacing: 0.06em;
        color: #fff;
        /* solid status colour (no transparency) so the contrast is what it says */
        background: var(--c);
        border: 1px solid color-mix(in srgb, var(--c) 70%, #000);
      }
      .status.ink {
        color: var(--on-accent, #0b0a1f);
      }
      @media (forced-colors: active) {
        .status {
          border-color: CanvasText;
        }
      }
    `,
  ],
})
export class StatusBadgeComponent {
  readonly status = input.required<StatusCondition>();
  protected readonly info = computed(() => {
    const s = this.status();
    return s === 'none' ? null : STATUS_INFO[s];
  });
  protected readonly darkInk = computed(() => DARK_INK.has(this.status()));
}
