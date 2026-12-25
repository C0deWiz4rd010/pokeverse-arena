import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { AnyFingerDirective } from './any-finger';
import type { InputMode } from './rift-input';

/** Opens the pause menu, in the fight and between two rooms, and says which key does the same. */
@Component({
  selector: 'pv-rift-pause-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, TranslatePipe],
  template: `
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
  styleUrl: './pause-button.scss',
})
export class RiftPauseButtonComponent {
  readonly mode = input.required<InputMode>();
  readonly pause = output<void>();

  protected readonly key = computed(
    () => ({ keys: 'Esc', pad: 'Start', touch: null })[this.mode()],
  );
}
