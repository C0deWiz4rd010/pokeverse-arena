/** How full a part of the Safari book is. The words beside it say the same. */
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'pv-safari-meter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[class.full]': 'have() >= all()' },
  template: `<i [style.width.%]="share()"></i>`,
  styles: `
    :host {
      display: block;
      height: 0.5rem;
      overflow: hidden;
      border-radius: 999px;
      background: color-mix(in srgb, var(--text) 14%, transparent);
    }
    i {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: var(--success);
      forced-color-adjust: none;
    }
    :host(.full) i {
      background: var(--accent-3);
    }
  `,
})
export class SafariMeterComponent {
  readonly have = input.required<number>();
  readonly all = input.required<number>();

  /** The first find already shows. */
  protected readonly share = computed(() => {
    const share = Math.min(100, (this.have() / Math.max(1, this.all())) * 100);
    return share && Math.max(4, share);
  });
}
