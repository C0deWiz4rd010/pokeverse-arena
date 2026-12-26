/** Moves the focus inside of a component once it is drawn again, for a press whose button is gone then. */
import { ElementRef, Injector, afterNextRender, inject } from '@angular/core';

/** Needs an injection context. Without it a dialog would lose the focus, and with it the Escape key. */
export function injectRefocus(): (selector: string) => void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const injector = inject(Injector);
  return (selector) =>
    void afterNextRender(
      { read: () => host.querySelector<HTMLElement>(selector)?.focus() },
      { injector },
    );
}
