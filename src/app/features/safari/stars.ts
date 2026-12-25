/** The way to three stars: what is safe, and what the next star still needs. */
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PluralPipe } from '../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { STAR_POINTS, stars } from '../../game/modes/safari/score';

const TOP = STAR_POINTS[STAR_POINTS.length - 1]!;

@Component({
  selector: 'pv-safari-stars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PluralPipe],
  template: `
    <div class="track" aria-hidden="true">
      <span class="done" [style.width.%]="share()"></span>
      @for (star of marks; track star.points) {
        <i [class.won]="points() >= star.points" [style.left.%]="star.at">
          {{ points() >= star.points ? '★' : '☆' }}
        </i>
      }
    </div>
    <p>
      @if (!over()) {
        <b>{{ points() | tn: '{0} point is safe' : '{0} points are safe' }}</b>
      }
      @if (missing(); as left) {
        <span>{{ '{0} more for the next star' | t: [left] }}</span>
      } @else {
        <span>{{ 'All three stars!' | t }}</span>
      }
    </p>
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-1);
    }
    .track {
      position: relative;
      height: 0.5rem;
      margin: 0.5rem 0.6rem 0.4rem 0;
      border-radius: 999px;
      background: color-mix(in srgb, var(--text) 14%, transparent);
    }
    .done {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: linear-gradient(90deg, var(--success), var(--accent-3));
      transition: width 0.5s ease;
    }
    i {
      position: absolute;
      top: 50%;
      color: var(--text-dim);
      font-size: 1.15rem;
      font-style: normal;
      line-height: 1;
      text-shadow:
        0 0 4px var(--bg),
        0 0 4px var(--bg);
      transform: translate(-50%, -54%);
    }
    .won {
      color: var(--accent-3);
      font-size: 1.5rem;
    }
    p {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 0 var(--space-2);
      margin: 0;
      font-size: var(--fs-sm);
    }
    span {
      color: var(--text-dim);
    }
  `,
})
export class SafariStarsComponent {
  /** Points that are safe. */
  readonly points = input.required<number>();
  /** The run is over, and its points stand above already. */
  readonly over = input(false);

  protected readonly marks = STAR_POINTS.map((points) => ({ points, at: (points / TOP) * 100 }));
  protected readonly share = computed(() => Math.min(100, (this.points() / TOP) * 100));
  protected readonly missing = computed(() => {
    const next = STAR_POINTS[stars(this.points())];
    return next === undefined ? 0 : next - this.points();
  });
}
