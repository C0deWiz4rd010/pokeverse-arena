/** How far it is to the next piece of equipment. Empty once all six are there. */
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { PluralPipe } from '../../core/i18n/i18n.pipes';
import { SAFARI_NAMES } from '../../game/modes/safari/names';
import { KIT } from '../../game/modes/safari/risk';
import { KIT_STARS } from '../../game/modes/safari/score';
import { SafariGlyphComponent } from './glyph';
import { KIT_LOOK } from './kit-look';
import { SafariService } from './safari.service';

@Component({
  selector: 'pv-safari-kit-goal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PluralPipe, SafariGlyphComponent],
  template: `
    @if (next(); as goal) {
      <p>
        <pv-safari-glyph [name]="look[goal.item].glyph" />
        <span>
          {{
            goal.left
              | tn
                : '{0} more star for: {1}'
                : '{0} more stars for: {1}'
                : [goal.left, names[goal.item]]
                : true
          }}
        </span>
      </p>
      <span class="track" aria-hidden="true"><i [style.width.%]="goal.share"></i></span>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-1);
      font-size: var(--fs-sm);
    }
    p {
      display: flex;
      align-items: center;
      gap: 0.4em;
      margin: 0;
    }
    pv-safari-glyph {
      color: var(--accent-3);
    }
    .track {
      height: 0.5rem;
      overflow: hidden;
      border-radius: 999px;
      background: color-mix(in srgb, var(--text) 14%, transparent);
    }
    .track i {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: var(--accent-3);
    }
  `,
})
export class SafariKitGoalComponent {
  private readonly safari = inject(SafariService);

  protected readonly names = SAFARI_NAMES.kit;
  protected readonly look = KIT_LOOK;
  protected readonly next = computed(() => {
    const level = this.safari.kit();
    const item = KIT[level];
    const target = KIT_STARS[level];
    if (!item || !target) return null;
    const from = KIT_STARS[level - 1] ?? 0;
    const { stars } = this.safari.meta();
    return { item, left: target - stars, share: ((stars - from) / (target - from)) * 100 };
  });
}
