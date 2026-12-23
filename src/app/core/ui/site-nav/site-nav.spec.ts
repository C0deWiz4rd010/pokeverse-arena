import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOVER_CLOSE_MS, SiteNavComponent } from './site-nav';

describe('SiteNavComponent', () => {
  let fixture: ComponentFixture<SiteNavComponent>;
  let el: HTMLElement;

  const button = (id: string) =>
    el.querySelector<HTMLButtonElement>(`[data-group="${id}"] button.trigger`)!;
  const list = (id: string) => el.querySelector<HTMLElement>(`#nav-${id}`)!;
  const links = (id: string) => Array.from(list(id).querySelectorAll<HTMLAnchorElement>('a'));
  const openLists = () => el.querySelectorAll('ul.list:not([hidden])').length;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const key = async (target: Element, name: string) => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
    );
    await settle();
  };
  const pointer = async (id: string, type: 'pointerenter' | 'pointerleave', kind = 'mouse') => {
    const event = new Event(type);
    Object.defineProperty(event, 'pointerType', { value: kind });
    el.querySelector(`[data-group="${id}"]`)!.dispatchEvent(event);
    await settle();
  };

  beforeEach(async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
    fixture = TestBed.createComponent(SiteNavComponent);
    el = fixture.nativeElement as HTMLElement;
    document.body.appendChild(el);
    await settle();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    el.remove();
  });

  it('shows five labelled items: four disclosures and one plain link', () => {
    const triggers = Array.from(el.querySelectorAll('nav .trigger'));
    expect(triggers.map((t) => t.textContent!.trim())).toEqual([
      'Pokédex',
      'Battle',
      'Adventure',
      'Lab',
      'Profile',
    ]);
    expect(triggers.map((t) => t.tagName)).toEqual(['BUTTON', 'BUTTON', 'BUTTON', 'BUTTON', 'A']);
    expect(el.querySelector('[role="menu"], [role="menuitem"]')).toBeNull();
  });

  it('wires each button to its list and describes every page', () => {
    for (const id of ['pokedex', 'battle', 'adventure', 'lab']) {
      expect(button(id).getAttribute('aria-controls')).toBe(`nav-${id}`);
      expect(button(id).getAttribute('aria-expanded')).toBe('false');
      expect(list(id).hidden).toBe(true);
    }
    for (const a of el.querySelectorAll('a.page')) {
      expect(a.querySelector('.page-label')!.textContent!.trim()).toBeTruthy();
      expect(a.querySelector('.page-hint')!.textContent!.trim()).toBeTruthy();
    }
  });

  it('opens one list at a time and closes on a second click', async () => {
    button('battle').click();
    await settle();
    expect(button('battle').getAttribute('aria-expanded')).toBe('true');
    expect(list('battle').hidden).toBe(false);
    button('lab').click();
    await settle();
    expect(button('battle').getAttribute('aria-expanded')).toBe('false');
    expect(openLists()).toBe(1);
    button('lab').click();
    await settle();
    expect(openLists()).toBe(0);
  });

  it('moves into and along the list with the arrow keys', async () => {
    button('battle').focus();
    await key(button('battle'), 'ArrowDown');
    const all = links('battle');
    expect(document.activeElement).toBe(all[0]);
    await key(all[0]!, 'ArrowDown');
    expect(document.activeElement).toBe(all[1]);
    await key(all[1]!, 'End');
    expect(document.activeElement).toBe(all.at(-1));
    await key(all.at(-1)!, 'ArrowDown');
    expect(document.activeElement).toBe(all[0]);
    await key(all[0]!, 'ArrowUp');
    expect(document.activeElement).toBe(button('battle'));
    expect(list('battle').hidden).toBe(false);
  });

  it('closes on Escape and returns focus to the button', async () => {
    button('lab').focus();
    await key(button('lab'), 'ArrowDown');
    await key(document.activeElement!, 'Escape');
    expect(openLists()).toBe(0);
    expect(document.activeElement).toBe(button('lab'));
  });

  it('closes when focus leaves the group or on an outside press', async () => {
    button('battle').focus();
    button('battle').click();
    await settle();
    links('battle')[0]!.focus();
    await settle();
    expect(openLists()).toBe(1);
    button('lab').focus();
    await settle();
    expect(openLists()).toBe(0);

    button('battle').click();
    await settle();
    list('battle').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await settle();
    expect(openLists()).toBe(1);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await settle();
    expect(openLists()).toBe(0);
  });

  it('closes on navigation, highlights the group and marks the page', async () => {
    button('lab').click();
    await settle();
    await TestBed.inject(Router).navigateByUrl('/arena');
    await settle();
    await settle();
    expect(openLists()).toBe(0);
    expect(button('battle').classList).toContain('active');
    expect(button('lab').classList).not.toContain('active');
    expect(el.querySelector('a[href="/arena"]')!.getAttribute('aria-current')).toBe('page');
    expect(el.querySelectorAll('a[aria-current="page"]')).toHaveLength(1);
  });

  it('reports a chosen link', async () => {
    const picked = vi.fn();
    fixture.componentInstance.navigated.subscribe(picked);
    button('battle').click();
    await settle();
    links('battle')[1]!.click();
    await settle();
    expect(picked).toHaveBeenCalledTimes(1);
    expect(openLists()).toBe(0);
  });

  it('opens on mouse hover, closes after a delay, and a click keeps it', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    await pointer('battle', 'pointerenter', 'touch');
    expect(openLists()).toBe(0);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const step = (ms: number) => {
      vi.advanceTimersByTime(ms);
      fixture.detectChanges();
    };
    const hover = (type: 'pointerenter' | 'pointerleave') => {
      const event = new Event(type);
      Object.defineProperty(event, 'pointerType', { value: 'mouse' });
      el.querySelector('[data-group="battle"]')!.dispatchEvent(event);
      fixture.detectChanges();
    };
    hover('pointerenter');
    expect(openLists()).toBe(1);
    hover('pointerleave');
    step(HOVER_CLOSE_MS - 1);
    expect(openLists()).toBe(1);
    step(1);
    expect(openLists()).toBe(0);

    hover('pointerenter');
    button('battle').click();
    fixture.detectChanges();
    hover('pointerleave');
    step(HOVER_CLOSE_MS);
    expect(openLists()).toBe(1);
  });

  it('turns into headed, always visible lists when the row does not fit', async () => {
    (fixture.componentInstance as unknown as { compact: { set(v: boolean): void } }).compact.set(
      true,
    );
    await settle();
    expect(el.querySelector('button')).toBeNull();
    expect(openLists()).toBe(4);
    expect(Array.from(el.querySelectorAll('h2.heading'), (h) => h.textContent!.trim())).toEqual([
      'Pokédex',
      'Battle',
      'Adventure',
      'Lab',
    ]);
    expect(list('lab').getAttribute('aria-labelledby')).toBe('nav-lab-heading');
  });
});
