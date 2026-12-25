import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { AnyFingerDirective } from './any-finger';
import type { HudState } from './hud-state';
import type { InputMode } from './rift-input';

/**
 * The top edge: your HP, what is wrong with you, and the pause button. What belongs to a run (room
 * dots, sparks, boss bar) goes between the tags of this element and lies below the HP.
 */
@Component({
  selector: 'pv-rift-hud',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, IconComponent, TranslatePipe],
  template: `
    @if (state(); as s) {
      <div class="you">
        <div
          class="hp"
          role="meter"
          aria-valuemin="0"
          [class.low]="s.low"
          [attr.aria-label]="'HP' | t"
          [attr.aria-valuemax]="s.maxHp"
          [attr.aria-valuenow]="s.hp"
          [attr.aria-valuetext]="s.hp + ' / ' + s.maxHp"
        >
          <pv-icon [name]="s.low ? 'heart-crack' : 'heart'" />
          <span class="bar"><span class="fill" [style.scale]="share() + ' 1'"></span></span>
          <span class="number">{{ s.hp }} / {{ s.maxHp }}</span>
        </div>
        @if (s.statuses.length) {
          <ul [attr.aria-label]="'Status' | t">
            @for (status of s.statuses; track status.text) {
              <li [class.good]="status.good">
                <pv-icon [name]="status.icon" />{{ status.text | t: status.params }}
              </li>
            }
          </ul>
        }
        <ng-content />
      </div>
    }
    <button
      type="button"
      class="pause"
      pvAnyFinger
      [attr.aria-label]="('Pause' | t) + (key() ? ', ' + key() : '')"
      (click)="pause.emit()"
    >
      <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">
        <rect x="6" y="4" width="4" height="16" rx="1" />
        <rect x="14" y="4" width="4" height="16" rx="1" />
      </svg>
      @if (key(); as k) {
        <kbd>{{ k }}</kbd>
      }
    </button>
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

  protected readonly share = computed(() => {
    const s = this.state();
    return s && s.maxHp > 0 ? s.hp / s.maxHp : 0;
  });
  protected readonly key = computed(
    () => ({ keys: 'Esc', pad: 'Start', touch: null })[this.mode()],
  );
}
