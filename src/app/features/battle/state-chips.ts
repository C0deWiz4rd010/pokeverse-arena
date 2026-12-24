import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import type { StateChip } from './battle-view';

/** Small status chips for a fighter: Substitute, Confused, Tera … (labels are translated). */
@Component({
  selector: 'pv-state-chips',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    @if (chips().length) {
      <div class="chips" role="list">
        @for (c of chips(); track c.id) {
          <span class="chip" role="listitem" [attr.data-tone]="c.tone">{{ c.label | t }}</span>
        }
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 0.25rem;
        margin-top: 0.25rem;
      }
      .chip {
        padding: 0.05rem 0.45rem;
        border-radius: 999px;
        font-size: var(--fs-xs, 0.75rem);
        font-weight: 700;
        line-height: 1.5;
        color: var(--text);
        background: rgba(255, 255, 255, 0.1);
        border: 1px solid rgba(255, 255, 255, 0.16);
      }
      .chip[data-tone='good'] {
        background: rgba(80, 220, 140, 0.2);
        border-color: rgba(80, 220, 140, 0.5);
      }
      .chip[data-tone='bad'] {
        background: rgba(255, 110, 120, 0.2);
        border-color: rgba(255, 110, 120, 0.5);
      }
      .chip[data-tone='info'] {
        background: rgba(120, 180, 255, 0.2);
        border-color: rgba(120, 180, 255, 0.5);
      }
    `,
  ],
})
export class StateChipsComponent {
  readonly chips = input.required<readonly StateChip[]>();
}
