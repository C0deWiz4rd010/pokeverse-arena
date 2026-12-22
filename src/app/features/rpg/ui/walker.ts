import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { TrainerLook } from '../../../game/rpg/trainer/look';
import { lookFor } from '../../../game/rpg/trainer/cast-looks';
import { SHEET_DIRS, TrainerArt } from './trainer-art';

/**
 * A trainer walking on the spot, by `look` or by sprite `key`. `--walker` is its width; the figure
 * is 16×24, so it stands half as tall again. Decorative.
 */
@Component({
  selector: 'pv-walker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  host: {
    'aria-hidden': 'true',
    '[style.background-image]': 'image()',
    '[style.--x]': 'x()',
    '[class.still]': '!walking()',
  },
  styles: `
    :host {
      display: inline-block;
      flex: none;
      width: var(--walker, 64px);
      height: calc(var(--walker, 64px) * 1.5);
      background-repeat: no-repeat;
      /* the sheet is 4 directions x 4 frames of 16 x 24 */
      background-size: calc(var(--walker, 64px) * 4) calc(var(--walker, 64px) * 6);
      background-position: calc(var(--walker, 64px) * var(--x) * -1) 0;
      image-rendering: pixelated;
    }
    @media (prefers-reduced-motion: no-preference) {
      :host:not(.still) { animation: walk 0.64s steps(4) infinite; }
    }
    @keyframes walk {
      to {
        background-position: calc(var(--walker, 64px) * var(--x) * -1) calc(var(--walker, 64px) * -6);
      }
    }
  `,
})
export class WalkerComponent {
  private readonly art = inject(TrainerArt);
  readonly key = input<string>();
  readonly look = input<TrainerLook>();
  readonly facing = input<'down' | 'up' | 'left' | 'right'>('down');
  readonly walking = input(true);
  protected readonly image = computed(() => {
    const url = this.art.sheetUrl(this.look() ?? lookFor(this.key() ?? ''));
    return url ? `url(${url})` : null;
  });
  protected readonly x = computed(() => SHEET_DIRS.indexOf(this.facing()));
}
