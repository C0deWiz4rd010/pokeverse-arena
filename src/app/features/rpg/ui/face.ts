import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CAST, FACES_URL, castCell } from '../../../game/rpg/cast';

const COLUMNS = 8;
const ROWS = Math.ceil(CAST.length / COLUMNS);

/**
 * A character's portrait, cut from the face atlas. Size it with CSS (`--face`); without a `label`
 * it is decoration and stays hidden from screen readers.
 */
@Component({
  selector: 'pv-face',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  host: {
    '[style.background-image]': "'url(' + url + ')'",
    '[style.background-size]': 'size',
    '[style.background-position]': 'position()',
    '[attr.role]': "label() ? 'img' : null",
    '[attr.aria-label]': 'label() || null',
    '[attr.aria-hidden]': "label() ? null : 'true'",
  },
  styles: `
    :host {
      display: inline-block;
      flex: none;
      width: var(--face, 3rem);
      height: var(--face, 3rem);
      background-repeat: no-repeat;
      image-rendering: pixelated;
    }
  `,
})
export class FaceComponent {
  readonly key = input.required<string>();
  readonly label = input('');
  protected readonly url = FACES_URL;
  protected readonly size = `${COLUMNS * 100}% ${ROWS * 100}%`;
  protected readonly position = computed(() => {
    const { col, row } = castCell(this.key());
    return `${(col * 100) / (COLUMNS - 1)}% ${(row * 100) / (ROWS - 1)}%`;
  });
}
