/** How hard the free expeditions are. Shown once a second rank is open. */
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { RadioGroupDirective } from '../../core/ui/radio-group/radio-group';
import { RANK_STARS, TOP_RANK } from '../../game/modes/safari/meta';
import { RANKS, loadout } from '../../game/modes/safari/risk';
import type { Rank } from '../../game/modes/safari/types';
import { SafariGlyphComponent } from './glyph';
import { SafariWords } from './safari-words';
import { SafariService } from './safari.service';

@Component({
  selector: 'pv-safari-rank-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, RadioGroupDirective, SafariGlyphComponent],
  template: `
    <div class="row">
      <span class="label" aria-hidden="true">{{ 'Rank' | t }}</span>
      <div
        class="ranks"
        pvRadioGroup
        [attr.aria-label]="'Rank' | t"
        aria-describedby="safari-ranks"
      >
        @for (rank of open(); track rank) {
          <button
            type="button"
            role="radio"
            [attr.aria-checked]="rank === pick()"
            [attr.tabindex]="rank === pick() ? 0 : -1"
            (click)="safari.pickRank(rank)"
          >
            <span class="sr-only">{{ 'Rank' | t }}&ngsp;</span>{{ rank }}
          </button>
        }
      </div>
    </div>
    <!-- Read out when another rank is chosen: the radio itself says only its number. -->
    <p aria-live="polite" aria-atomic="true">
      <span><pv-safari-glyph name="ball" /> {{ 'Balls' | t }} {{ balls() }}</span>
      <span
        ><pv-safari-glyph name="steps" />
        {{ '+{0}% risk per step' | t: [words.percent(rules().unrest)] }}</span
      >
      @if (rules().flee; as flee) {
        <span>{{ '{0}% run away after a miss' | t: [flee] }}</span>
      }
    </p>
    <p class="hint" id="safari-ranks">
      <span>{{ 'Higher ranks are harder: fewer balls, more risk.' | t }}</span>
      @if (goal(); as ranks) {
        <span>{{
          '{0} stars in one expedition on rank {1} open rank {2}.'
            | t: [need, ranks.on, ranks.opens]
        }}</span>
      }
    </p>
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-1);
      margin-bottom: var(--space-3);
    }
    .row {
      display: flex;
      align-items: center;
      gap: var(--space-3);
    }
    .label {
      font-weight: 700;
    }
    .ranks {
      display: flex;
      flex: 1;
      gap: 2px;
      max-width: 18rem;
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-sm);
      background: var(--surface);
    }
    button {
      flex: 1 1 0;
      min-width: 0;
      min-height: var(--tap);
      padding: 0;
      border: 0;
      border-radius: calc(var(--radius-sm) - 1px);
      background: none;
      color: var(--text-dim);
      font-size: var(--fs-md);
      font-variant-numeric: tabular-nums;
    }
    /* Not by colour alone: the chosen rank is also filled, bold and underlined. */
    button[aria-checked='true'] {
      background: color-mix(in srgb, var(--accent-3) 22%, transparent);
      box-shadow: inset 0 -3px 0 var(--accent-3);
      color: var(--text);
      font-weight: 800;
    }
    p {
      display: flex;
      flex-wrap: wrap;
      gap: 0 var(--space-3);
      margin: 0;
      font-size: var(--fs-sm);
    }
    p span {
      display: inline-flex;
      align-items: center;
      gap: 0.3em;
    }
    pv-safari-glyph {
      color: var(--accent-3);
    }
    .hint {
      color: var(--text-dim);
      font-size: var(--fs-xs);
    }
    @media (forced-colors: active) {
      button[aria-checked='true'] {
        outline: 2px solid Highlight;
        outline-offset: -3px;
      }
    }
  `,
})
export class SafariRankPickerComponent {
  protected readonly safari = inject(SafariService);
  protected readonly words = inject(SafariWords);

  protected readonly need = RANK_STARS;
  protected readonly pick = computed(() => this.safari.meta().pick);
  protected readonly open = computed(() =>
    Array.from({ length: this.safari.meta().rank }, (_, i) => (i + 1) as Rank),
  );
  protected readonly rules = computed(() => RANKS[this.pick()]);
  /** With the balls of the equipment, as the run will really start. */
  protected readonly balls = computed(() => loadout(this.pick(), this.safari.kit()).balls);
  /** Only the highest open rank opens another one, so that is what the sentence is about. */
  protected readonly goal = computed(() => {
    const { rank } = this.safari.meta();
    return rank < TOP_RANK ? { on: rank, opens: rank + 1 } : null;
  });
}
