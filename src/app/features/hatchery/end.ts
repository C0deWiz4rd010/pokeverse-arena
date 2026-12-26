/** After the last week: points, stars and what was handed over. Step E4-3b makes a whole result of it. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { spriteUrl } from '../../core/utils/dex';
import { starPoints, stars } from '../../game/modes/hatchery/score';
import type { HatcheryState } from '../../game/modes/hatchery/types';
import { HatcheryWords } from './hatchery-words';

/** Input: `state`. Outputs: `again`, `back`. */
@Component({
  selector: 'pv-hatchery-end',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <section class="glass" aria-labelledby="hatchery-end">
      <h2 id="hatchery-end" tabindex="-1">
        {{ (state().closed ? 'Your run is finished!' : 'You gave this run up.') | t }}
      </h2>
      <p class="stars">
        @for (star of stars(); track $index) {
          <span aria-hidden="true" [class.on]="star">{{ star ? '★' : '☆' }}</span>
        }
        <span class="sr-only">{{ '{0} of 3 stars' | t: [count()] }}</span>
      </p>
      <p class="points">{{ '{0} points' | t: [state().points] }}</p>
      @if (next(); as points) {
        <p>{{ 'The next star comes at {0} points.' | t: [points] }}</p>
      }
      @if (given().length) {
        <h3>{{ 'Handed over' | t }}</h3>
        <ul>
          @for (one of given(); track one.no) {
            <li>
              <img [src]="one.sprite" alt="" width="48" height="48" />
              <span>{{ one.text }}</span>
              <b>{{ '{0} points' | t: [one.points] }}</b>
            </li>
          }
        </ul>
      }
      <div class="buttons">
        <button type="button" class="btn btn-primary" (click)="again.emit()">
          {{ 'New run' | t }}
        </button>
        <button type="button" class="btn" (click)="back.emit()">{{ 'Back' | t }}</button>
      </div>
    </section>
  `,
  styles: `
    section {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
      width: min(34rem, 100%);
      margin-inline: auto;
      padding: var(--space-3);
      text-align: center;
    }
    h2,
    h3,
    p {
      margin: 0;
    }
    h2 {
      font-size: var(--fs-lg);
    }
    h3 {
      font-size: var(--fs-md);
      text-align: left;
    }
    .stars {
      color: var(--text-faint);
      font-size: 2.2rem;

      .on {
        color: var(--accent-3);
      }
    }
    .points {
      font-size: var(--fs-xl);
      font-weight: 800;
    }
    ul {
      display: grid;
      gap: var(--space-1);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--space-2);
      font-size: var(--fs-sm);
      text-align: left;
      overflow-wrap: anywhere;
    }
    img {
      image-rendering: pixelated;
    }
    .buttons {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);

      .btn {
        flex: 1 1 8rem;
        min-height: var(--tap);
      }
    }
  `,
})
export class HatcheryEndComponent {
  private readonly words = inject(HatcheryWords);

  readonly state = input.required<HatcheryState>();
  readonly again = output<void>();
  readonly back = output<void>();

  protected readonly count = computed(() => stars(this.state().points, this.state().weeks));
  protected readonly stars = computed(() => [1, 2, 3].map((n) => n <= this.count()));
  protected readonly next = computed(() => {
    const { points, weeks } = this.state();
    return starPoints(weeks).find((min) => min > points) ?? null;
  });
  protected readonly given = computed(() =>
    this.state().delivered.map(({ order, animal, points }) => ({
      no: order.no,
      points,
      sprite: spriteUrl(animal.dex, animal.shiny),
      text: this.words.order(order),
    })),
  );
}
