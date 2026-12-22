import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CHARS_URL, castCell } from '../../../game/rpg/cast';

/** Columns of a character's block in the atlas. */
const DIRECTIONS = { down: 0, up: 1, left: 2, right: 3 } as const;

/**
 * A character walking on the spot, from the sprite atlas (four 16 px frames per direction).
 * Size it with `--walker`; decorative.
 */
@Component({
  selector: 'pv-walker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  host: {
    'aria-hidden': 'true',
    '[style.background-image]': "'url(' + url + ')'",
    '[style.--x]': 'x()',
    '[style.--y]': 'y()',
    '[class.still]': '!walking()',
  },
  styles: `
    :host {
      display: inline-block;
      flex: none;
      width: var(--walker, 64px);
      height: var(--walker, 64px);
      background-repeat: no-repeat;
      /* the atlas is 32 x 20 frames of 16 px */
      background-size: calc(var(--walker, 64px) * 32) calc(var(--walker, 64px) * 20);
      background-position: calc(var(--walker, 64px) * var(--x) * -1) calc(var(--walker, 64px) * var(--y) * -1);
      image-rendering: pixelated;
    }
    @media (prefers-reduced-motion: no-preference) {
      :host:not(.still) { animation: walk 0.64s steps(4) infinite; }
    }
    @keyframes walk {
      to {
        background-position: calc(var(--walker, 64px) * var(--x) * -1) calc(var(--walker, 64px) * (var(--y) + 4) * -1);
      }
    }
  `,
})
export class WalkerComponent {
  readonly key = input.required<string>();
  readonly facing = input<keyof typeof DIRECTIONS>('down');
  readonly walking = input(true);
  protected readonly url = CHARS_URL;
  protected readonly x = computed(() => castCell(this.key()).col * 4 + DIRECTIONS[this.facing()]);
  protected readonly y = computed(() => castCell(this.key()).row * 4);
}
