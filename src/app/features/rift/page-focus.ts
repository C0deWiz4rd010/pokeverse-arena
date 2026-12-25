import { ElementRef, Injector, afterNextRender, inject, type Signal } from '@angular/core';

/** Keeps the focus on the page while its parts come and go. Only while a component is created. */
export class PageFocus {
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor(private readonly heading: Signal<ElementRef<HTMLElement>>) {}

  /**
   * Before a control of this page goes away: a focus on it, or one that was nowhere, moves to the
   * heading, so that the next Tab reaches the way on. Any other place keeps it.
   */
  keep(): void {
    const { activeElement } = document;
    if (activeElement === document.body || this.host.contains(activeElement)) this.toHeading();
  }

  /**
   * The heading stands for the game: with the focus on the pause button, the space bar would open
   * the menu again instead of rolling away. After the next picture, because a menu that is still
   * open lets nothing else have the focus.
   */
  toHeading(): void {
    afterNextRender(() => this.heading().nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }
}
