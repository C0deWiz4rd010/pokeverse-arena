/** A new run while one is open: going on with the old one is the first thing on offer. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { PokerDialogComponent } from './dialog';

/**
 * Input: `daily` = the open run is the scored one of a day, `'older'` when that is not today: the
 * run of today is another one then, and may be the very one that was just asked for. Outputs: `resume`,
 * `replace`, `closed`.
 */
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

  readonly daily = input.required<boolean | 'older'>();
  readonly resume = output<void>();
  readonly replace = output<void>();
  readonly closed = output<void>();

  protected readonly text = computed(() => {
    switch (this.daily()) {
      case 'older':
        return this.i18n.t(
          'Your Daily Dex Poker from an earlier day ends here and earns no coins.',
        );
      case true:
        return this.i18n.t('Your Daily Dex Poker ends here and earns no coins.');
      default:
        return this.i18n.t('The open one ends here. Rounds won still count.');
    }
  });
}
