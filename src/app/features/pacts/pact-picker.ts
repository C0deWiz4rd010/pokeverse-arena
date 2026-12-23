import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import {
  PACTS,
  fitsPact,
  pactWeight,
  MAX_PACT_WEIGHT,
  type PactId,
  type SealMode,
} from '../../game/run/pacts';
import { SealMarksComponent } from './seal-marks';

/** Checkboxes for the pacts of a new run; rows that would be too heavy are locked. */
@Component({
  selector: 'pv-pact-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, SealMarksComponent],
  template: `
    <fieldset class="pacts">
      <legend>{{ 'Pacts (optional)' | t }}</legend>
      <p class="hint">{{ 'Take on a handicap and earn seals.' | t }}</p>
      <ul>
        @for (row of rows(); track row.pact.id) {
          <li>
            <label [class.on]="row.on" [class.locked]="row.locked">
              <input
                type="checkbox"
                [checked]="row.on"
                [disabled]="row.locked"
                (change)="toggle(row.pact.id)"
              />
              <span class="body">
                <span class="name">{{ row.pact.name | t }}</span>
                <span class="rule">{{ row.pact.rule | t }}</span>
                <span class="meta">
                  <span>{{ 'Weight {0}' | t: [row.pact.weight] }}</span>
                  <pv-seal-marks [mode]="mode()" [pact]="row.pact.id" />
                  @if (row.locked) {
                    <span class="heavy">{{ 'Too heavy' | t }}</span>
                  }
                </span>
              </span>
            </label>
          </li>
        }
      </ul>
      <p class="total" role="status">{{ 'Weight {0}/{1}' | t: [weight(), max] }}</p>
    </fieldset>
  `,
  styleUrl: './pact-picker.scss',
})
export class PactPickerComponent {
  readonly chosen = model<readonly PactId[]>([]);
  readonly mode = input.required<SealMode>();

  protected readonly max = MAX_PACT_WEIGHT;
  protected readonly weight = computed(() => pactWeight(this.chosen()));
  protected readonly rows = computed(() =>
    PACTS.map((pact) => {
      const on = this.chosen().includes(pact.id);
      return { pact, on, locked: !on && !fitsPact(this.chosen(), pact.id) };
    }),
  );

  protected toggle(id: PactId): void {
    this.chosen.update((list) =>
      list.includes(id) ? list.filter((p) => p !== id) : fitsPact(list, id) ? [...list, id] : list,
    );
  }
}
