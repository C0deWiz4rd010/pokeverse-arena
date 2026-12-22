import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { RpgService } from '../rpg.service';
import { FieldMenuComponent } from './field-menu';

describe('FieldMenuComponent', () => {
  beforeEach(() => localStorage.clear());

  function setup() {
    TestBed.inject(RpgService);
    const fixture = TestBed.createComponent(FieldMenuComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('does not lock page scrolling (it replaces the field, it is not a modal)', () => {
    const { fixture, el } = setup();
    expect(document.body.style.overflow).toBe('');
    fixture.destroy();
    el.remove();
  });

  it('moves between tabs with the arrow keys and links them to the panel', () => {
    const { fixture, el } = setup();
    const tabs = el.querySelectorAll<HTMLElement>('[role="tab"]');
    tabs[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(tabs[1]);
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('true');
    const panel = el.querySelector('[role="tabpanel"]')!;
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[1]!.id);
    expect(tabs[1]!.getAttribute('aria-controls')).toBe(panel.id);
    fixture.destroy();
    el.remove();
  });
});
