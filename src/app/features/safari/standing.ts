/** Where an open run stands, in one line: steps, balls and safe points. */
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import type { SafariState } from '../../game/modes/safari/types';
import { SafariGlyphComponent } from './glyph';

@Component({
  selector: 'pv-safari-standing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, SafariGlyphComponent],
  template: `
    <span
      ><pv-safari-glyph name="steps" /> {{ 'Steps' | t }} <b>{{ state().steps }}</b></span
    >
    <span
      ><pv-safari-glyph name="ball" /> {{ 'Balls' | t }} <b>{{ state().balls }}</b></span
    >
    <span
      ><pv-safari-glyph name="tent" /> {{ 'Safe' | t }} <b>{{ state().banked }}</b></span
    >
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-1) var(--space-4);
      color: var(--text-dim);
      font-size: var(--fs-sm);
    }
    span {
      display: inline-flex;
      align-items: center;
      gap: 0.35em;
    }
    b {
      color: var(--text);
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class SafariStandingComponent {
  readonly state = input.required<SafariState>();
}
