import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { sealMarks, type PactId, type SealMode } from '../../game/run/pacts';
import { SealStore } from './seal.store';

/** The three seals of one pact: filled or hollow, so they read without colour. */
@Component({
  selector: 'pv-seal-marks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <span role="img" [attr.aria-label]="'Seals: {0} of {1}' | t: [count(), marks().length]">
      @for (on of marks(); track $index) {
        <span aria-hidden="true" [class.on]="on">{{ on ? '◆' : '◇' }}</span>
      }
    </span>
  `,
  styles: `
    :host {
      white-space: nowrap;
      letter-spacing: 0.15em;
    }
    .on {
      color: var(--accent-3);
    }
  `,
})
export class SealMarksComponent {
  private readonly seals = inject(SealStore);
  readonly mode = input.required<SealMode>();
  readonly pact = input.required<PactId>();

  protected readonly marks = computed(() =>
    sealMarks(this.seals.earned(), this.mode(), this.pact()),
  );
  protected readonly count = computed(() => this.marks().filter(Boolean).length);
}
