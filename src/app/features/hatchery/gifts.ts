/** The reputation on the start page: what it has opened, what comes next, and the heir who waits. */
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { LEVEL_POINTS } from '../../game/modes/hatchery/score';
// Only the bar; the Safari itself stays out of this chunk.
import { SafariMeterComponent } from '../safari/meter';
import { HatcheryAnimalComponent } from './animal-line';
import { GIFT_TEXTS, openGifts } from './gift-words';
import { HatcheryService } from './hatchery.service';
import { HatcheryTreeLinkComponent } from './tree-link';

@Component({
  selector: 'pv-hatchery-gifts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IconComponent,
    SafariMeterComponent,
    HatcheryAnimalComponent,
    HatcheryTreeLinkComponent,
  ],
  template: `
    <section class="glass" aria-labelledby="hatchery-gifts">
      <h2 id="hatchery-gifts">{{ 'Your reputation' | t }}</h2>
      <p>
        <strong class="points">{{ '{0} points' | t: [points()] }}</strong>
        {{ 'Every run you finish adds its points. They open gifts for your free runs.' | t }}
      </p>
      @if (open().length) {
        <ul [attr.aria-label]="'Open gifts' | t">
          @for (gift of open(); track gift) {
            <li>
              <pv-icon name="check" /> <span>{{ gift | t }}</span>
            </li>
          }
        </ul>
      }
      @if (next(); as gift) {
        <div class="next">
          <p>
            <strong>{{ 'Next gift, {0} more points:' | t: [gift.left] }}</strong>
            {{ gift.text | t }}
          </p>
          <pv-safari-meter [have]="points()" [all]="gift.at" />
        </div>
      } @else {
        <p>{{ 'You have opened every gift!' | t }}</p>
      }
      @if (hatchery.heir(); as heir) {
        <div class="heir">
          <p>
            <pv-icon name="heart" />
            {{ 'Your heir comes along to your next free run:' | t }}
          </p>
          <pv-hatchery-animal [animal]="heir" [wanted]="nobody" />
        </div>
      }
      <pv-hatchery-tree-link />
    </section>
  `,
  styles: `
    section,
    .next,
    .heir {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
    }
    section {
      padding: var(--space-3);
    }
    h2,
    p {
      margin: 0;
      overflow-wrap: anywhere;
    }
    h2 {
      font-size: var(--fs-lg);
      line-height: 1.25;
    }
    p,
    li {
      font-size: var(--fs-sm);
      line-height: 1.4;
    }
    .points {
      display: block;
      font-size: var(--fs-md);
    }
    .next {
      gap: var(--space-1);
    }
    .heir {
      gap: var(--space-1);
      padding-top: var(--space-2);
      border-top: 1px solid var(--glass-border);
      /* The line of an animal asks how wide its own box is. */
      container-type: inline-size;
    }
    ul {
      display: grid;
      gap: 0.2rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: grid;
      grid-template-columns: 1.2rem minmax(0, 1fr);
      gap: 0.4rem;
    }
    li pv-icon {
      margin-top: 0.15em;
      color: var(--success);
    }
    .heir pv-icon {
      color: var(--accent-3);
      vertical-align: -0.12em;
    }
  `,
})
export class HatcheryGiftsComponent {
  protected readonly hatchery = inject(HatcheryService);
  /** No order is there yet that could ask for one of its moves. */
  protected readonly nobody: ReadonlySet<number> = new Set();

  protected readonly points = computed(() => this.hatchery.meta().points);
  protected readonly open = computed(() => openGifts(this.hatchery.level()));
  protected readonly next = computed(() => {
    const level = this.hatchery.level();
    const at = LEVEL_POINTS[level];
    return at === undefined ? null : { at, left: at - this.points(), text: GIFT_TEXTS[level]! };
  });
}
