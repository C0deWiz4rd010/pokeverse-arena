import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { pactById, type PactId } from '../../game/run/pacts';

/** The pacts in force, with their rules, in the run header. */
@Component({
  selector: 'pv-pact-chips',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    @if (list().length) {
      <ul [attr.aria-label]="'Pacts' | t">
        @for (pact of list(); track pact.id) {
          <li>
            <strong>{{ pact.name | t }}</strong> {{ pact.rule | t }}
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: block;
      text-align: left;
    }
    ul {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      margin: 0.4rem 0;
      padding: 0;
      list-style: none;
    }
    li {
      padding: 0.2rem 0.6rem;
      border: 1px solid color-mix(in srgb, var(--accent-3) 45%, transparent);
      border-radius: var(--radius-sm);
      font-size: 0.75rem;
    }
  `,
})
export class PactChipsComponent {
  readonly pacts = input.required<readonly PactId[]>();
  protected readonly list = computed(() => this.pacts().map(pactById));
}
