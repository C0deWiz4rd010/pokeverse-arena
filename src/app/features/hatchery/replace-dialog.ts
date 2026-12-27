/**
 * A new run while one is open: going on with the old one is the first thing on offer. It costs what
 * giving up costs, so it says the same.
 */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { animalOf } from '../../game/modes/hatchery/stable';
import type { HatcheryState } from '../../game/modes/hatchery/types';
import { PokerDialogComponent } from '../poker/dialog';
import { HatcheryWords } from './hatchery-words';

/**
 * Inputs: `state` of the open run; `daily` = it is the scored one of a day, `'older'` when that is not
 * today: the run of today is another one then, and may be the very one that was just asked for.
 * Outputs: `resume`, `replace`, `closed`.
 */
@Component({
  selector: 'pv-hatchery-replace',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PokerDialogComponent],
  template: `
    <pv-poker-dialog [title]="'Start a new run?' | t" (closed)="closed.emit()">
      <p>{{ text() }}</p>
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
  private readonly i18n = inject(I18nService);
  private readonly words = inject(HatcheryWords);

  readonly state = input.required<HatcheryState>();
  readonly daily = input.required<boolean | 'older'>();
  readonly resume = output<void>();
  readonly replace = output<void>();
  readonly closed = output<void>();

  protected readonly text = computed(() => {
    switch (this.daily()) {
      case 'older':
        return this.i18n.t('Your Daily Hatchery from an earlier day ends then and earns no coins.');
      case true:
        return this.i18n.t('Your Daily Hatchery ends then and earns no coins.');
      default:
        return this.free(this.state());
    }
  });

  /** Only a finished run brings its points and its heir. */
  private free(state: HatcheryState): string {
    const isClosing = state.phase === 'closing';
    const heir = animalOf(state, state.heir);
    return [
      isClosing
        ? this.i18n.t('Your open run is on its closing day. It ends then.')
        : this.i18n.t('Your open run in week {0} ends then.', [state.week]),
      ...(state.points ? [this.i18n.t("Its points won't count for your reputation.")] : []),
      ...(heir ? [this.i18n.t("{0} won't be your heir.", [this.words.who(heir)])] : []),
      ...(isClosing && (state.points || heir)
        ? [this.i18n.t('If you finish it first, you keep everything.')]
        : []),
    ].join(' ');
  }
}
