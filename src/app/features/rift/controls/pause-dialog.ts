import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { SpeciesNamesService } from '../../../core/api/species-names';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { typeColorVar } from '../../../core/ui/format';
import { IconComponent } from '../../../core/ui/icon/icon';
import { ModalDirective } from '../../../core/ui/modal/modal';
import { RiftOptionsButtonComponent } from '../options/options-button';
import { AnyFingerDirective } from './any-finger';
import { keyOf, type ButtonInfo } from './labels';
import type { InputMode } from './rift-input';

/** What closes the menu or presses a button in it. */
const PRESSES: readonly string[] = ['Escape', 'Enter', ' '];

/** The game stands still: go on or leave, and which button does what. */
@Component({
  selector: 'pv-rift-pause',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AnyFingerDirective,
    IconComponent,
    ModalDirective,
    RiftOptionsButtonComponent,
    RouterLink,
    TranslatePipe,
  ],
  template: `
    <div
      class="layer"
      role="dialog"
      aria-labelledby="rift-pause"
      pvModal
      (pvModalClose)="goOn.emit()"
    >
      <div class="panel">
        <h2 id="rift-pause">{{ 'Paused' | t }}</h2>
        <div class="actions">
          <button
            type="button"
            class="btn btn-primary"
            data-autofocus
            pvAnyFinger
            (click)="goOn.emit()"
          >
            {{ 'Continue' | t }}
          </button>
          <pv-rift-options-button />
          <a class="btn btn-ghost" pvAnyFinger routerLink="/play">{{ 'Leave' | t }}</a>
        </div>
        <ul [attr.aria-label]="'Your attacks' | t">
          @for (row of rows(); track row.id) {
            <li>
              <span class="sign" [style.--c]="row.color"><pv-icon [name]="row.icon" /></span>
              <span class="name">{{ row.name }}</span>
              @if (row.key) {
                <kbd>{{ row.key }}</kbd>
              }
            </li>
          }
        </ul>
        @if (mode() === 'keys') {
          <p>{{ 'Walk with WASD or the arrow keys. The keys 1 to 4 attack too.' | t }}</p>
        } @else if (mode() === 'pad') {
          <p>{{ 'Walk with the left stick or the d-pad.' | t }}</p>
        }
      </div>
    </div>
  `,
  styleUrl: './pause-dialog.scss',
})
export class RiftPauseComponent {
  readonly buttons = input.required<readonly ButtonInfo[]>();
  readonly mode = input.required<InputMode>();
  readonly goOn = output<void>();

  private readonly i18n = inject(I18nService);
  private readonly names = inject(SpeciesNamesService);

  constructor() {
    // On the way down, before the dialog and its buttons hear of it.
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.addEventListener(
      'keydown',
      ignoreRepeats,
      true,
    );
  }

  /** The attacks first; the dodge has the lowest number but comes last. */
  protected readonly rows = computed(() => {
    const [dodge, ...attacks] = this.buttons();
    return [...attacks, dodge!].map((button) => ({
      id: button.id,
      icon: button.icon,
      color: button.type ? typeColorVar(button.type) : null,
      name: button.move ? this.names.move(button.move) : this.i18n.t('Dodge'),
      key: keyOf(this.mode(), button.id, this.i18n.t('Space')),
    }));
  });
}

/** The key that opened a menu may still be down, and its repeats must not press anything in it. */
export function ignoreRepeats(event: KeyboardEvent): void {
  if (!event.repeat || !PRESSES.includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
}
