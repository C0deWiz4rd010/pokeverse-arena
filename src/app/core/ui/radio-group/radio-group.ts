import { Directive, ElementRef, inject } from '@angular/core';

/** Where an arrow key moves within a group of `count` options (`null`: not a group key). */
function targetIndex(key: string, from: number, count: number): number | null {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (from + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (from - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/**
 * Segmented control as an ARIA radio group: arrows / Home / End move to and select the next
 * option. Give each option `role="radio"`, `[attr.aria-checked]` and a roving
 * `[attr.tabindex]` (0 on the checked one, else -1); the group needs its own accessible name.
 */
@Directive({
  selector: '[pvRadioGroup]',
  host: { role: 'radiogroup', '(keydown)': 'onKeydown($event)' },
})
export class RadioGroupDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected onKeydown(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const radios = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)'),
    );
    const from = radios.indexOf(event.target as HTMLButtonElement);
    if (from < 0) return;
    const to = targetIndex(event.key, from, radios.length);
    if (to === null) return;
    event.preventDefault();
    event.stopPropagation();
    radios[to]!.focus();
    radios[to]!.click();
  }
}
