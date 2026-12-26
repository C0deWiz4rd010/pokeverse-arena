/** The sign of a way: steps, a fish or waves. Its name always stands beside it. */
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../../core/ui/icon/icon';
import type { Way } from '../../game/modes/safari/types';
import { SafariGlyphComponent } from './glyph';

@Component({
  selector: 'pv-safari-way-sign',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, SafariGlyphComponent],
  host: { 'aria-hidden': 'true' },
  template: `
    @switch (way()) {
      @case ('foot') {
        <pv-safari-glyph name="steps" />
      }
      @case ('rod') {
        <pv-icon name="fish" />
      }
      @case ('surf') {
        <pv-icon name="waves" />
      }
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
  `,
})
export class SafariWaySignComponent {
  readonly way = input.required<Way>();
}
