import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { RadioGroupDirective } from './radio-group';

@Component({
  imports: [RadioGroupDirective],
  template: `
    <div pvRadioGroup aria-label="Size">
      @for (o of options; track o) {
        <button
          type="button"
          role="radio"
          [attr.aria-checked]="value() === o"
          [attr.tabindex]="value() === o ? 0 : -1"
          (click)="value.set(o)"
        >
          {{ o }}
        </button>
      }
    </div>
  `,
})
class Host {
  readonly options = ['s', 'm', 'l'];
  readonly value = signal('s');
}

describe('RadioGroupDirective', () => {
  it('moves and selects with arrows, Home and End, wrapping around', async () => {
    const fixture = TestBed.createComponent(Host);
    document.body.appendChild(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const radios = [...el.querySelectorAll('button')];
    expect(el.querySelector('div')!.getAttribute('role')).toBe('radiogroup');
    const press = (key: string) => {
      const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      (document.activeElement as HTMLElement).dispatchEvent(ev);
      fixture.detectChanges();
      return ev;
    };
    radios[0]!.focus();
    expect(press('ArrowRight').defaultPrevented).toBe(true);
    expect(fixture.componentInstance.value()).toBe('m');
    expect(document.activeElement).toBe(radios[1]);
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
    press('End');
    press('ArrowDown');
    expect(fixture.componentInstance.value()).toBe('s');
    press('ArrowLeft');
    expect(fixture.componentInstance.value()).toBe('l');
    press('Home');
    expect(fixture.componentInstance.value()).toBe('s');
    expect(press('a').defaultPrevented).toBe(false);
    el.remove();
  });
});
