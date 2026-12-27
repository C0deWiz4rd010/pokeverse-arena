/** Tells once that its element is on screen: whatever comes late can take the focus only then. */
import { Directive, afterNextRender, output } from '@angular/core';

@Directive({ selector: '[pvDrawn]' })
export class DrawnDirective {
  readonly pvDrawn = output<void>();

  constructor() {
    afterNextRender(() => this.pvDrawn.emit());
  }
}
