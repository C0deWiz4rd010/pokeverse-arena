import { Directive, ElementRef, inject } from '@angular/core';

/**
 * Browsers make a click only for a finger that is alone on the screen, and in a fight a thumb
 * nearly always rests on the stick. Lets every finger click the button or link this is put on, if it
 * also began there: a thumb that held an attack may be lifted over a button that has just appeared.
 */
@Directive({
  selector: '[pvAnyFinger]',
  host: {
    '(pointerdown)': 'finger = $event.pointerId',
    '(pointerup)': 'lift($event)',
    '(touchend)': 'end($event)',
  },
})
export class AnyFingerDirective {
  private readonly control = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** The finger that went down here last. */
  protected finger: number | null = null;
  private clicked = false;

  /** A touch belongs to the control it began on, wherever it goes; one that scrolls is cancelled. */
  protected lift({ pointerId, pointerType, clientX, clientY }: PointerEvent): void {
    const { left, top, right, bottom } = this.control.getBoundingClientRect();
    const inside = clientX >= left && clientX <= right && clientY >= top && clientY <= bottom;
    const own = pointerId === this.finger;
    if (own) this.finger = null;
    this.clicked = pointerType === 'touch' && inside && own;
    if (this.clicked) this.control.click();
  }

  /** The click of the browser would be a second one, on whatever lies here by then. */
  protected end(event: Event): void {
    if (this.clicked && event.cancelable) event.preventDefault();
    this.clicked = false;
  }
}
