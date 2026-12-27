import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import type { IconName } from '../../../core/ui/icon/icons.data';

/**
 * One chapter of the collector's book. All of them are closed at first: so a phone has room for the whole
 * list, and it says how much of each you have.
 */
@Component({
  selector: 'pv-rift-fold',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, TranslatePipe],
  template: `
    <details>
      <!-- A tabindex, because the gamepad looks for one. -->
      <summary tabindex="0">
        <pv-icon [name]="icon()" [style.--c]="color()" />
        <h3>{{ name() | t }}</h3>
        <span>
          @if (have() === all()) {
            <pv-icon name="check" [strokeWidth]="3" />
          }
          {{ '{0} of {1}' | t: [have(), all()] }}
        </span>
      </summary>
      <div><ng-content /></div>
    </details>
  `,
  styleUrl: './fold.scss',
})
export class RiftFoldComponent {
  readonly icon = input.required<IconName>();
  readonly color = input('var(--accent-3)');
  readonly name = input.required<string>();
  readonly have = input.required<number>();
  readonly all = input.required<number>();
}
