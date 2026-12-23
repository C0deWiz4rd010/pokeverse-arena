import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { EMPTY_META } from '../../game/modes/daybook/meta';
import { DaybookArchiveComponent } from './archive';

describe('DaybookArchiveComponent', () => {
  const mount = async () => {
    const fixture = TestBed.createComponent(DaybookArchiveComponent);
    fixture.componentRef.setInput('meta', EMPTY_META);
    fixture.componentRef.setInput('today', '2026-12-30');
    const practised: string[] = [];
    fixture.componentInstance.practise.subscribe((day) => practised.push(day));
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const cells = () => [...el.querySelectorAll<HTMLButtonElement>('.day')];
    return { fixture, el, cells, practised };
  };

  it('is one tab stop that the arrows move, and practises a past day only', async () => {
    const { fixture, el, cells, practised } = await mount();
    expect(cells()).toHaveLength(8);
    expect(cells().filter((c) => c.tabIndex === 0)).toEqual([cells()[7]]);
    expect(el.textContent).not.toContain('Practise this day');

    cells()[7]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    await fixture.whenStable();
    expect(document.activeElement).toBe(cells()[6]);
    expect(cells()[6]!.getAttribute('aria-pressed')).toBe('true');
    el.querySelector<HTMLButtonElement>('.detail .btn-primary')!.click();
    expect(practised).toEqual(['2026-12-29']);
    el.remove();
  });
  it('offers no practice for the day of the unfinished page', async () => {
    const { fixture, el, cells } = await mount();
    fixture.componentRef.setInput('unfinished', '2026-12-29');
    cells()[6]!.click();
    await fixture.whenStable();
    expect(el.textContent).not.toContain('Practise this day');
    el.remove();
  });
});
