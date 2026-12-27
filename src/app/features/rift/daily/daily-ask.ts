import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { PluralPipe } from '../../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { ModalDirective } from '../../../core/ui/modal/modal';
import { AnyFingerDirective } from '../controls/any-finger';
import { Settling } from '../offer/settle';

/**
 * The question before today's run takes the place of an older one. As in the pause menu, the first button
 * is the one that loses nothing.
 */
@Component({
  selector: 'pv-rift-daily-ask',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, ModalDirective, PluralPipe, TranslatePipe],
  template: `
    <div
      class="layer"
      role="dialog"
      aria-labelledby="rift-daily-ask"
      aria-describedby="rift-daily-ask-text"
      pvModal
      (pvModalClose)="answer.emit(false)"
    >
      <div class="panel">
        <h2 id="rift-daily-ask">{{ 'Start the Daily Run of today?' | t }}</h2>
        <p id="rift-daily-ask-text" class="fate">
          {{ 'Your older Daily Run then ends and brings no coins.' | t }}
          @if (shards(); as more) {
            {{ more | tn: 'You keep its {0} Rift shard.' : 'You keep its {0} Rift shards.' }}
          }
        </p>
        <div class="actions">
          <button
            type="button"
            class="btn btn-primary"
            data-autofocus
            data-pad-back
            pvAnyFinger
            (click)="answer.emit(false)"
          >
            {{ 'Keep the older run' | t }}
          </button>
          <button
            type="button"
            class="btn"
            pvAnyFinger
            [attr.aria-disabled]="settling.ready() ? null : true"
            (click)="begin()"
          >
            {{ 'End it and start today’s run' | t }}
          </button>
        </div>
      </div>
    </div>
  `,
  // The same small panel as the pause menu.
  styleUrls: ['../controls/pause-dialog.scss', '../camp/ask.scss'],
})
export class RiftDailyAskComponent {
  /** What the older run has brought, and what stays yours. */
  readonly shards = input.required<number>();
  readonly answer = output<boolean>();

  protected readonly settling = new Settling();

  constructor() {
    this.settling.begin();
    inject(DestroyRef).onDestroy(() => this.settling.stop());
    this.settling.watch(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
  }

  protected begin(): void {
    if (this.settling.allows()) this.answer.emit(true);
  }
}
