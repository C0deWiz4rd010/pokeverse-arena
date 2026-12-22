import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { TrainerLook } from '../../../game/rpg/trainer/look';
import { lookFor } from '../../../game/rpg/trainer/cast-looks';
import { TrainerArt } from './trainer-art';

/**
 * A trainer's portrait, by `look` or by sprite `key`. Size it with CSS (`--face`); without a
 * `label` it is decoration and stays hidden from screen readers.
 */
@Component({
  selector: 'pv-face',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  host: {
    '[style.background-image]': 'image()',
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
      background-size: 100% 100%;
      image-rendering: pixelated;
    }
  `,
})
export class FaceComponent {
  private readonly art = inject(TrainerArt);
  readonly key = input<string>();
  readonly look = input<TrainerLook>();
  readonly label = input('');
  protected readonly image = computed(() => {
    const url = this.art.portraitUrl(this.look() ?? lookFor(this.key() ?? ''));
    return url ? `url(${url})` : null;
  });
}
