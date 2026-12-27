import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { AnyFingerDirective } from '../controls/any-finger';
import { OptionsMenu, type MenuPage } from './options-menu';

/** The Daily Run has a card of its own, see `start/daily-card.ts`. */
type ButtonPage = Exclude<MenuPage, 'daily'>;

/** The words on the button, and those for a page that could not be fetched. */
const WORDS: Readonly<Record<ButtonPage, readonly [name: string, failed: string]>> = {
  options: ['Options', 'The options did not load. Check your connection and try again.'],
  help: ['Help', 'The help did not load. Check your connection and try again.'],
  camp: ['Rift Camp', 'The camp did not load. Check your connection and try again.'],
  book: [
    'Collector’s book',
    'The collector’s book did not load. Check your connection and try again.',
  ],
};

/** The way to one of these pages, the same in every menu, and what to do if it does not come. */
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
      {{ label() ?? words()[0] | t }}
    </button>
    @if (menu.failed() === page()) {
      <p role="alert">{{ words()[1] | t }}</p>
    }
  `,
  styleUrl: './options-button.scss',
})
export class RiftOptionsButtonComponent {
  readonly page = input<ButtonPage>('options');
  /** Instead of the name of the page. */
  readonly label = input<string>();
  /** Cards wait a moment before they can be pressed, see `CardPage`. */
  readonly ready = input(true);
  /** Asked with every press. */
  readonly may = input<() => boolean>(() => true);

  protected readonly menu = inject(OptionsMenu);
  protected readonly words = computed(() => WORDS[this.page()]);

  protected open(): void {
    if (this.may()()) void this.menu.open(this.page());
  }
}
