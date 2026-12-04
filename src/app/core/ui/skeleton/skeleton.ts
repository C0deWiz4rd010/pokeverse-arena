import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Shared loading placeholder ("skeleton") that reserves the size of content that is still
 * loading, so the page does not jump when it arrives. Decorative: hidden from assistive
 * tech — pair it with a status message (e.g. a `pv-spinner` label or `aria-busy`).
 * The shimmer only runs when motion is welcome.
 *
 *   <pv-skeleton shape="circle" width="8rem" />
 *   <pv-skeleton shape="line" width="60%" />
 *   <pv-skeleton shape="block" height="12rem" />
 */
@Component({
  selector: 'pv-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[attr.data-shape]': 'shape()',
    '[style.width]': 'width()',
    '[style.height]': 'height()',
  },
  template: ``,
  styles: `
    :host {
      display: block;
      width: 100%;
      height: 0.85rem;
      border-radius: 999px;
      background: linear-gradient(
        100deg,
        rgba(255, 255, 255, 0.05) 40%,
        rgba(255, 255, 255, 0.14) 50%,
        rgba(255, 255, 255, 0.05) 60%
      );
      background-color: rgba(255, 255, 255, 0.05);
      background-size: 200% 100%;
    }
    :host([data-shape='block']) {
      height: 6rem;
      border-radius: var(--radius-sm);
    }
    :host([data-shape='circle']) {
      width: 3rem;
      aspect-ratio: 1;
      height: auto;
      border-radius: 50%;
    }
    @media (prefers-reduced-motion: no-preference) {
      :host {
        animation: pv-skeleton-shimmer 1.4s linear infinite;
      }
    }
    @keyframes pv-skeleton-shimmer {
      to {
        background-position: -200% 0;
      }
    }
    @media (forced-colors: active) {
      :host {
        border: 1px solid GrayText;
      }
    }
  `,
})
export class SkeletonComponent {
  /** `line` (text row, default), `block` (card / image area) or `circle` (avatar / sprite). */
  readonly shape = input<'line' | 'block' | 'circle'>('line');
  /** Any CSS length (e.g. `60%`, `8rem`); defaults per shape. */
  readonly width = input<string | null>(null);
  /** Any CSS length; defaults per shape (a circle follows its width). */
  readonly height = input<string | null>(null);
}
