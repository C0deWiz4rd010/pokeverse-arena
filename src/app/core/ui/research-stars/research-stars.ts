import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '../../i18n/translate.pipe';

/** Research stars of a species: filled ones are earned, and the number stands next to them. */
@Component({
  selector: 'pv-research-stars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    @for (on of slots(); track $index) {
      <svg viewBox="0 0 24 24" aria-hidden="true" [class.on]="on">
        <path d="M12 2.8l2.8 5.8 6.4.9-4.6 4.5 1.1 6.3L12 17.3l-5.7 3 1.1-6.3-4.6-4.5 6.4-.9z" />
      </svg>
    }
    <span>{{ '{0} of {1} stars' | t: [stars(), of()] }}</span>
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.2rem;
    }
    svg {
      width: 1.35rem;
      height: 1.35rem;
      fill: none;
      stroke: var(--text-faint);
      stroke-width: 1.6;
      stroke-linejoin: round;
    }
    .on {
      fill: var(--accent-3);
      stroke: var(--accent-3);
    }
    span {
      margin-left: 0.3rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    @media (forced-colors: active) {
      svg {
        stroke: CanvasText;
      }
      .on {
        fill: CanvasText;
      }
    }
  `,
})
export class ResearchStarsComponent {
  /** Stars earned. */
  readonly stars = input.required<number>();
  readonly of = input(5);

  protected readonly slots = computed(() =>
    Array.from({ length: this.of() }, (_, i) => i < this.stars()),
  );
}
