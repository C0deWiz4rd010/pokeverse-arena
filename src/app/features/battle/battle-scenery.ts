import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { sceneryBackdrop } from '../../game/rpg/backdrops';
import { BACKGROUNDS, type BackgroundId } from '../../game/shop/backgrounds';
import { BattleBackdropComponent } from '../rpg/battle/battle-backdrop';

/**
 * A battle background from the coin shop, filling its positioned parent. The dark layer over the
 * picture keeps fighters and damage numbers readable. Load it with `@defer`: it brings the
 * Adventure's scenes and their pictures along.
 */
@Component({
  selector: 'pv-battle-scenery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BattleBackdropComponent],
  host: { 'aria-hidden': 'true' },
  template: `<pv-battle-backdrop [scene]="scene()" /><span class="scrim"></span>`,
  styles: `
    :host,
    .scrim {
      position: absolute;
      inset: 0;
      border-radius: inherit;
      pointer-events: none;
    }
    .scrim {
      background: rgba(5, 5, 20, 0.35);
    }
  `,
})
export class BattleSceneryComponent {
  readonly background = input.required<BackgroundId>();
  protected readonly scene = computed(() => {
    const { scenery, hour } = BACKGROUNDS[this.background()];
    return sceneryBackdrop(scenery, hour);
  });
}
