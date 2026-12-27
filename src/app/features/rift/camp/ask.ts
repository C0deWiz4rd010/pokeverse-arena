import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import type { I18nText } from '../../../core/i18n/i18n-params';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { ModalDirective } from '../../../core/ui/modal/modal';
import { AnyFingerDirective } from '../controls/any-finger';
import { Settling } from '../offer/settle';

/**
 * The question before a purchase, in the words of the coin shop. Not its dialog, which lies outside the
 * game: the gamepad would not get there. The second press of a double one does not count yet, or it
 * would buy without anybody having read the question.
 */
@Component({
  selector: 'pv-rift-ask',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, ModalDirective, TranslatePipe],
  template: `
    <div
      class="layer"
      role="dialog"
      aria-labelledby="rift-ask"
      aria-describedby="rift-ask-text"
      pvModal
      (pvModalClose)="answer.emit(false)"
    >
      <div class="panel">
        <h2 id="rift-ask">{{ 'Buy {0}?' | t: [what()] }}</h2>
        <p id="rift-ask-text" class="fate">
          {{
            'It costs {0} Rift shards. You will have {1} left.' | t: [price(), shards() - price()]
          }}
        </p>
        <div class="actions">
          <button type="button" class="btn" data-pad-back pvAnyFinger (click)="answer.emit(false)">
            {{ 'Cancel' | t }}
          </button>
          <button
            type="button"
            class="btn btn-primary"
            data-autofocus
            pvAnyFinger
            [attr.aria-disabled]="settling.ready() ? null : true"
            (click)="buy()"
          >
            {{ 'Buy' | t }}
          </button>
        </div>
      </div>
    </div>
  `,
  // The same small panel as the pause menu.
  styleUrls: ['../controls/pause-dialog.scss', './ask.scss'],
})
export class RiftAskComponent {
  readonly what = input.required<I18nText | string>();
  readonly price = input.required<number>();
  /** What you have now. */
  readonly shards = input.required<number>();
  readonly answer = output<boolean>();

  protected readonly settling = new Settling();

  constructor() {
    this.settling.begin();
    inject(DestroyRef).onDestroy(() => this.settling.stop());
    this.settling.watch(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
  }

  protected buy(): void {
    if (this.settling.allows()) this.answer.emit(true);
  }
}
