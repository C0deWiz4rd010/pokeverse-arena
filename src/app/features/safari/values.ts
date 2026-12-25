/** Steps, balls, baits and unrest on one line. */
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { SAFARI_NAMES, moodOf } from '../../game/modes/safari/names';
import type { SafariState } from '../../game/modes/safari/types';
import { SafariGlyphComponent } from './glyph';
import { SafariWords } from './safari-words';

const NOTCHES = [1, 2, 3, 4, 5] as const;
/** Unrest in per mille that fills one notch: two are "alert", four are "wild". */
const PER_NOTCH = 40;

@Component({
  selector: 'pv-safari-values',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, SafariGlyphComponent],
  template: `
    <dl>
      <div [class.low]="state().steps <= 5">
        <dt>{{ 'Steps' | t }}</dt>
        <dd><pv-safari-glyph name="steps" />{{ state().steps }}</dd>
      </div>
      <div [class.low]="state().balls <= 4">
        <dt>{{ 'Balls' | t }}</dt>
        <dd><pv-safari-glyph name="ball" />{{ state().balls }}</dd>
      </div>
      <div>
        <dt>{{ 'Bait' | t }}</dt>
        <dd><pv-safari-glyph name="bait" />{{ state().bait }}</dd>
      </div>
      <div class="unrest" [attr.data-mood]="mood()">
        <dt>
          <span class="word">{{ 'Unrest' | t }}</span
          >&ngsp;<b>{{ '{0}%' | t: [words.percent(state().unrest)] }}</b>
        </dt>
        <dd>
          <span class="bar" aria-hidden="true">
            @for (notch of notches; track notch) {
              <i [class.full]="notch <= filled()"></i>
            }
          </span>
          {{ moods[mood()] | t }}
        </dd>
      </div>
    </dl>
  `,
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
    dl {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr)) minmax(0, 2.3fr);
      gap: var(--space-1);
      margin: 0;
      font-size: var(--fs-xs);
      line-height: 1.1;
    }
    div {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 2px;
      min-width: 0;
      min-height: 34px;
      padding: 0 var(--space-1);
      border-radius: 6px;
      background: var(--surface);
      text-align: center;
    }
    dt {
      color: var(--text-dim);
      letter-spacing: -0.01em;
      white-space: nowrap;
    }
    dt b {
      color: var(--text);
    }
    dd {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.25em;
      margin: 0;
      font-size: var(--fs-sm);
      font-weight: 800;
      font-variant-numeric: tabular-nums;
    }
    /* Running out: a frame as well, so it is not colour alone. */
    .low {
      box-shadow: inset 0 0 0 1px var(--accent-3);
    }
    .low dd {
      color: var(--accent-3);
    }
    .unrest dd {
      gap: 0.4em;
      font-size: var(--fs-xs);
      --mood: var(--success);
      color: var(--mood);
    }
    .unrest[data-mood='alert'] dd {
      --mood: var(--accent-3);
    }
    .unrest[data-mood='wild'] dd {
      --mood: var(--danger);
    }
    /* Large text: the unrest gets a line of its own. */
    @container (max-width: 15.5rem) {
      dl {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
      .unrest {
        grid-column: 1 / -1;
      }
    }
    /* A phone held sideways: the signs say it, the words stay for screen readers. */
    @media (max-height: 480px) and (max-width: 767.98px) and (orientation: landscape) {
      dl {
        grid-template-columns: repeat(3, auto) minmax(0, 1fr);
      }
      div {
        flex-direction: row;
        align-items: center;
        min-height: 20px;
        padding: 0 0.25rem;
      }
      .unrest {
        flex-direction: row-reverse;
        gap: 0.4em;
      }
      .bar i {
        width: 0.4rem;
      }
      div:not(.unrest) dt,
      dt .word {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
      }
    }
    .bar {
      display: flex;
      gap: 2px;
    }
    .bar i {
      width: 0.6rem;
      height: 0.55rem;
      border: 1px solid var(--mood);
      border-radius: 2px;
    }
    .bar i.full {
      background: var(--mood);
      forced-color-adjust: none;
    }
  `,
})
export class SafariValuesComponent {
  readonly state = input.required<SafariState>();

  protected readonly words = inject(SafariWords);
  protected readonly notches = NOTCHES;
  protected readonly moods = SAFARI_NAMES.mood;
  protected readonly mood = computed(() => moodOf(this.state().unrest));
  protected readonly filled = computed(() => Math.floor(this.state().unrest / PER_NOTCH));
}
