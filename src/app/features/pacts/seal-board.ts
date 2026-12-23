import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { PACTS, type SealMode } from '../../game/run/pacts';
import { SealMarksComponent } from './seal-marks';

/** Hub overview: which pacts exist and which of their seals this mode has given out. */
@Component({
  selector: 'pv-seal-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, SealMarksComponent],
  template: `
    <section [attr.aria-label]="'Seals' | t">
      <h2>{{ 'Seals' | t }}</h2>
      <p>
        {{
          mode() === 'spire'
            ? ('Swear a pact at the start of a climb. Beating the guardian on floor 5, 10 or 15 earns its seal.'
              | t)
            : ('Swear a pact at the start of a march. Beating the guardian on wave 10, 20 or 30 earns its seal.'
              | t)
        }}
      </p>
      <ul>
        @for (pact of pacts; track pact.id) {
          <li>
            <span>{{ pact.name | t }}</span>
            <pv-seal-marks [mode]="mode()" [pact]="pact.id" />
          </li>
        }
      </ul>
    </section>
  `,
  styles: `
    :host {
      display: block;
      text-align: left;
    }
    h2 {
      margin: 0 0 0.25rem;
      font-size: 1rem;
    }
    p {
      margin: 0 0 0.5rem;
      color: var(--text-dim);
      font-size: 0.82rem;
    }
    ul {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
      gap: 0.4rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      justify-content: space-between;
      gap: 0.6rem;
      padding: 0.45rem 0.6rem;
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-sm);
      font-size: 0.85rem;
      font-weight: 600;
    }
  `,
})
export class SealBoardComponent {
  readonly mode = input.required<SealMode>();
  protected readonly pacts = PACTS;
}
