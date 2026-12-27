import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { AnyFingerDirective } from '../controls/any-finger';
import { OptionsMenu } from './options-menu';

/** The way to the options, the same in every menu, and what to do when they cannot be fetched. */
@Component({
  selector: 'pv-rift-options-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, TranslatePipe],
  template: `
    <button
      type="button"
      class="btn btn-ghost"
      pvAnyFinger
      [attr.aria-disabled]="ready() ? null : true"
      (click)="open()"
    >
      {{ 'Options' | t }}
    </button>
    @if (menu.failed()) {
      <p role="alert">
        {{ 'The options did not load. Check your connection and try again.' | t }}
      </p>
    }
  `,
  styleUrl: './options-button.scss',
})
export class RiftOptionsButtonComponent {
  /** Cards wait a moment before they can be pressed, see `CardPage`. */
  readonly ready = input(true);
  /** Asked with every press. */
  readonly may = input<() => boolean>(() => true);

  protected readonly menu = inject(OptionsMenu);

  protected open(): void {
    if (this.may()()) void this.menu.open();
  }
}
