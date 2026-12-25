import { Directive, ElementRef, inject } from '@angular/core';

/**
 * Browsers make a click only for a finger that is alone on the screen, and in a fight a thumb
 * nearly always rests on the stick. Lets every finger click the button or link this is put on.
 */
@Directive({
  selector: '[pvAnyFinger]',
  host: { '(pointerup)': 'lift($event)', '(touchend)': 'end($event)' },
})
export class AnyFingerDirective {
  private readonly control = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private clicked = false;

  /** A touch belongs to the control it began on, wherever it goes; one that scrolls is cancelled. */
  protected lift({ pointerType, clientX, clientY }: PointerEvent): void {
    const { left, top, right, bottom } = this.control.getBoundingClientRect();
    const inside = clientX >= left && clientX <= right && clientY >= top && clientY <= bottom;
    this.clicked = pointerType === 'touch' && inside;
    if (this.clicked) this.control.click();
  }

  /** The click of the browser would be a second one, on whatever lies here by then. */
  protected end(event: Event): void {
    if (this.clicked && event.cancelable) event.preventDefault();
    this.clicked = false;
  }
}
