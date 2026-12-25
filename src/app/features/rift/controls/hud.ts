import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { RiftHpComponent } from './hp';
import type { HudState } from './hud-state';
import { RiftPauseButtonComponent } from './pause-button';
import type { InputMode } from './rift-input';

/**
 * The top edge: your HP, what is wrong with you, and the pause button. What belongs to a run (room
 * dots, Sparks, boss bar) goes between the tags of this element and lies below the HP, above the
 * status signs that come and go.
 */
@Component({
  selector: 'pv-rift-hud',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RiftHpComponent, RiftPauseButtonComponent, TranslatePipe],
  template: `
    @if (state(); as s) {
      <div class="you">
        <pv-rift-hp [hp]="s.hp" [maxHp]="s.maxHp" />
        <ng-content />
        @if (s.statuses.length) {
          <ul [attr.aria-label]="'Status' | t">
            @for (status of s.statuses; track status.text) {
              <li [class.good]="status.good">
                <pv-icon [name]="status.icon" />{{ status.text | t: status.params }}
              </li>
            }
          </ul>
        }
      </div>
    }
    <pv-rift-pause-button [mode]="mode()" (pause)="pause.emit()" />
  `,
  styleUrl: './hud.scss',
  host: { '[class.swap]': 'swap()' },
})
export class RiftHudComponent {
  readonly state = input<HudState | null>(null);
  readonly mode = input.required<InputMode>();
  /** Everything on the other side, see the controls. */
  readonly swap = input(false);
  readonly pause = output<void>();
}
