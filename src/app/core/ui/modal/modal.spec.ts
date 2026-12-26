import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModalDirective } from './modal';
import { OverlayService } from './overlay.service';

@Component({
  imports: [ModalDirective],
  template: `
    <button id="opener" type="button">open</button>
    @if (open()) {
      <div id="panel" role="dialog" pvModal (pvModalClose)="closed.set(true)">
        <button id="first" type="button">first</button>
        <button id="last" type="button">last</button>
      </div>
    }
  `,
})
class HostComponent {
  readonly open = signal(false);
  readonly closed = signal(false);
}

/** Two modals: B is opened later, on top of A (B nested in A's DOM, like a sub-dialog). */
@Component({
  imports: [ModalDirective],
  template: `
    <button id="opener" type="button">open</button>
    <div data-keep-live id="toasts"><button id="toast" type="button">toast</button></div>
    @if (openA()) {
      <div id="a" role="dialog" pvModal (pvModalClose)="openA.set(false)">
        <button id="a-btn" type="button">a</button>
        @if (openB()) {
          <div id="b" role="dialog" pvModal (pvModalClose)="openB.set(false)">
            <button id="b-btn" type="button">b</button>
          </div>
        }
      </div>
    }
    @if (openC()) {
      <div id="c" role="dialog" pvModal (pvModalClose)="openC.set(false)">
        <input id="c-input" />
      </div>
    }
  `,
})
class StackHostComponent {
  readonly openA = signal(false);
  readonly openB = signal(false);
  readonly openC = signal(false);
}

describe('ModalDirective', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLElement>('#opener')?.focus();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    return { fixture, el };
  }

  const key = (target: Element, k: string, shiftKey = false) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true }),
    );

  it('moves focus into the dialog and marks it modal', () => {
    const { el } = setup();
    expect(document.activeElement?.id).toBe('first');
    expect(el.querySelector('#panel')?.getAttribute('aria-modal')).toBe('true');
  });

  it('keeps Tab and Shift+Tab inside the dialog', () => {
    const { el } = setup();
    const first = el.querySelector<HTMLElement>('#first') as HTMLElement;
    const last = el.querySelector<HTMLElement>('#last') as HTMLElement;
    last.focus();
    key(last, 'Tab');
    expect(document.activeElement).toBe(first);
    key(first, 'Tab', true);
    expect(document.activeElement).toBe(last);
  });

  it('emits close on Escape and returns focus to the opener afterwards', () => {
    vi.useFakeTimers();
    const { fixture, el } = setup();
    key(el.querySelector('#panel') as Element, 'Escape');
    expect(fixture.componentInstance.closed()).toBe(true);
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    vi.runAllTimers();
    expect(document.activeElement?.id).toBe('opener');
  });

  it.each([true, false])('asks for a visible ring only for a gamepad (%s)', (byPad) => {
    vi.useFakeTimers();
    TestBed.inject(OverlayService).byPad.set(byPad);
    const spy = vi.spyOn(HTMLElement.prototype, 'focus');
    const { fixture } = setup();
    expect(spy.mock.lastCall?.[0]?.focusVisible).toBe(byPad || undefined);
    spy.mockClear();
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    vi.runAllTimers();
    expect(spy.mock.contexts).toEqual([document.querySelector('#opener')]);
    expect(spy.mock.lastCall?.[0]?.focusVisible).toBe(byPad || undefined);
  });

  it('makes the page behind inert and locks scrolling while open, then restores both', () => {
    const { fixture, el } = setup();
    expect(el.querySelector('#opener')?.hasAttribute('inert')).toBe(true);
    expect(el.querySelector('#panel')?.hasAttribute('inert')).toBe(false);
    expect(document.body.style.overflow).toBe('hidden');

    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    expect(el.querySelector('#opener')?.hasAttribute('inert')).toBe(false);
    expect(document.body.style.overflow).toBe('');
  });

  it('keeps elements marked data-keep-live (scrims) interactive', () => {
    const { fixture, el } = setup();
    // The scrim lives next to the panel in real templates; emulate it here.
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    const scrim = document.createElement('div');
    scrim.setAttribute('data-keep-live', '');
    el.appendChild(scrim);
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    expect(scrim.hasAttribute('inert')).toBe(false);
    expect(el.querySelector('#opener')?.hasAttribute('inert')).toBe(true);
  });

  describe('stacked modals', () => {
    function stack() {
      const fixture = TestBed.createComponent(StackHostComponent);
      document.body.appendChild(fixture.nativeElement);
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      const $ = (sel: string) => el.querySelector(sel) as HTMLElement;
      return { fixture, el, $, c: fixture.componentInstance };
    }

    it('a second modal opened over the first takes focus instead of deadlocking', () => {
      const { fixture, $, c } = stack();
      c.openA.set(true);
      fixture.detectChanges();
      expect(document.activeElement?.id).toBe('a-btn');
      c.openC.set(true);
      fixture.detectChanges();
      // C is usable: not inert, focused; A is now behind and inert
      expect($('#c').closest('[inert]')).toBeNull();
      expect(document.activeElement?.id).toBe('c-input');
      expect($('#a').hasAttribute('inert')).toBe(true);
      // the keep-live toast region stays reachable throughout
      expect($('#toasts').closest('[inert]')).toBeNull();

      c.openC.set(false);
      fixture.detectChanges();
      expect($('#a').hasAttribute('inert')).toBe(false);
      expect($('#opener').hasAttribute('inert')).toBe(true);
      c.openA.set(false);
      fixture.detectChanges();
      expect($('#opener').hasAttribute('inert')).toBe(false);
      expect(document.body.style.overflow).toBe('');
    });

    it('Escape closes only the top-most modal, even when nested', () => {
      const { fixture, $, c } = stack();
      c.openA.set(true);
      fixture.detectChanges();
      c.openB.set(true);
      fixture.detectChanges();
      key($('#b-btn'), 'Escape');
      fixture.detectChanges();
      expect(c.openB()).toBe(false);
      expect(c.openA()).toBe(true);
      key($('#a-btn'), 'Escape');
      fixture.detectChanges();
      expect(c.openA()).toBe(false);
    });
  });
});
