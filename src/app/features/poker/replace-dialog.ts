/** A new run while one is open: going on with the old one is the first thing on offer. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { PokerDialogComponent } from './dialog';

/** Input: `daily` = the open run is one with a day. Outputs: `resume`, `replace`, `closed`. */
@Component({
  selector: 'pv-poker-replace',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PokerDialogComponent],
  template: `
    <pv-poker-dialog [title]="'Start a new run?' | t" (closed)="closed.emit()">
      <p>{{ text() }}</p>
      <button class="btn" type="button" foot (click)="replace.emit()">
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
export class PokerReplaceComponent {
  private readonly i18n = inject(I18nService);

  readonly daily = input.required<boolean>();
  readonly resume = output<void>();
  readonly replace = output<void>();
  readonly closed = output<void>();

  protected readonly text = computed(() =>
    this.daily()
      ? this.i18n.t('Your daily run ends here and earns no coins.')
      : this.i18n.t('The open one ends here. Rounds won still count.'),
  );
}
