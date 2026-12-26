/** A new run while one is open: going on with the old one is the first thing on offer. */
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { PokerDialogComponent } from '../poker/dialog';

/** Input: `week` of the open run. Outputs: `resume`, `replace`, `closed`. */
@Component({
  selector: 'pv-hatchery-replace',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PokerDialogComponent],
  template: `
    <pv-poker-dialog [title]="'Start a new run?' | t" (closed)="closed.emit()">
      <p>{{ 'Your open run in week {0} ends then.' | t: [week()] }}</p>
      <button class="btn" type="button" foot data-replace (click)="replace.emit()">
        {{ 'New run' | t }}
      </button>
      <button class="btn btn-primary" type="button" foot data-autofocus (click)="resume.emit()">
        {{ 'Resume' | t }}
      </button>
    </pv-poker-dialog>
  `,
  styles: `
    p {
      margin: 0;
      line-height: 1.45;
    }
    .btn {
      min-height: var(--tap);
    }
  `,
})
export class HatcheryReplaceComponent {
  readonly week = input.required<number>();
  readonly resume = output<void>();
  readonly replace = output<void>();
  readonly closed = output<void>();
}
