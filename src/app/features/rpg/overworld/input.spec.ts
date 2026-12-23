import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OverworldInput, type OverworldInputHost } from './input';
import { InputHub } from '../../../core/input/input-hub';

function setup(phase = 'overworld') {
  const ctx = { blocked: false };
  const calls = { interact: 0, menu: 0, fired: [] as string[] };
  const host: OverworldInputHost = {
    phase: () => phase,
    interact: () => { calls.interact++; },
    openMenu: () => { calls.menu++; },
    fire: (p) => { calls.fired.push(p); },
  };
  const surface = document.createElement('div');
  document.body.appendChild(surface);
  const input = new OverworldInput(host, new InputHub(() => ctx.blocked));
  input.attach(surface);
  return Object.assign(ctx, { input, calls, surface });
}

const key = (type: 'keydown' | 'keyup', k: string, shift = false) =>
  window.dispatchEvent(new KeyboardEvent(type, { key: k, shiftKey: shift, cancelable: true }));

function pointer(el: HTMLElement, type: string, x: number, y: number, id = 1) {
  const e = new Event(type, { bubbles: true }) as Event & Record<string, unknown>;
  Object.assign(e, { pointerId: id, clientX: x, clientY: y });
  el.dispatchEvent(e);
}

describe('OverworldInput', () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => { ctx = setup(); });
  afterEach(() => { ctx.input.detach(); ctx.surface.remove(); });

  it('walks while an arrow is held and stops on release', () => {
    key('keydown', 'ArrowLeft');
    expect(ctx.input.next()).toBe('left');
    key('keyup', 'ArrowLeft');
    expect(ctx.input.next()).toBeNull();
  });

  it('the most recently pressed direction wins', () => {
    key('keydown', 'ArrowUp');
    key('keydown', 'ArrowRight');
    expect(ctx.input.next()).toBe('right');
    key('keyup', 'ArrowRight');
    expect(ctx.input.next()).toBe('up');
  });

  it('forgets held keys when the window loses focus or the tab is hidden', () => {
    key('keydown', 'd');
    window.dispatchEvent(new Event('blur'));
    expect(ctx.input.next()).toBeNull();
    key('keydown', 's');
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    expect(ctx.input.next()).toBeNull();
  });

  it('Shift runs, and the touch toggle is sticky', () => {
    key('keydown', 'ArrowUp', true);
    expect(ctx.input.isRunning()).toBe(true);
    key('keyup', 'ArrowUp', false);
    expect(ctx.input.isRunning()).toBe(false);
    ctx.input.toggleRun();
    expect(ctx.input.isRunning()).toBe(true);
  });

  it('Z interacts and Escape opens the menu — but not while typing in a field', () => {
    key('keydown', 'z');
    key('keydown', 'Escape');
    expect([ctx.calls.interact, ctx.calls.menu]).toEqual([1, 1]);
    const field = document.createElement('input');
    document.body.appendChild(field);
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true }));
    expect(ctx.calls.interact).toBe(1);
    field.remove();
  });

  it('ignores steering while an overlay owns the screen', () => {
    ctx.input.detach();
    ctx = setup('dialogue');
    key('keydown', 'ArrowUp');
    ctx.input.press('left');
    expect(ctx.input.next()).toBeNull();
  });

  it('a swipe steers and a quick still tap interacts', () => {
    pointer(ctx.surface, 'pointerdown', 100, 100);
    pointer(ctx.surface, 'pointermove', 100, 160);
    expect(ctx.input.next()).toBe('down');
    pointer(ctx.surface, 'pointerup', 100, 160);
    expect(ctx.input.next()).toBeNull();
    expect(ctx.calls.interact).toBe(0);
    pointer(ctx.surface, 'pointerdown', 50, 50, 2);
    pointer(ctx.surface, 'pointerup', 50, 50, 2);
    expect(ctx.calls.interact).toBe(1);
  });

  it('a cancelled touch stops the walk and never counts as a tap', () => {
    pointer(ctx.surface, 'pointerdown', 100, 100);
    pointer(ctx.surface, 'pointermove', 160, 100);
    expect(ctx.input.next()).toBe('right');
    pointer(ctx.surface, 'pointercancel', 160, 100);
    expect(ctx.input.next()).toBeNull();
    expect(ctx.calls.interact).toBe(0);
  });

  it('stops listening after detach', () => {
    ctx.input.detach();
    key('keydown', 'ArrowUp');
    expect(ctx.input.next()).toBeNull();
  });
});

describe('OverworldInput keyboard capture', () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => { ctx = setup(); });
  afterEach(() => { ctx.input.detach(); ctx.surface.remove(); });

  const send = (target: EventTarget, k: string, init: KeyboardEventInit = {}) => {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(e);
    return e;
  };

  it('leaves browser shortcuts alone', () => {
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(send(window, 'd', init).defaultPrevented).toBe(false);
      send(window, 'x', init);
    }
    expect([ctx.input.next(), ctx.calls.menu]).toEqual([null, 0]);
  });

  it('leaves Enter and Space to a focused control', () => {
    const button = document.createElement('button');
    document.body.appendChild(button);
    expect(send(button, 'Enter').defaultPrevented).toBe(false);
    send(button, ' ');
    expect(ctx.calls.interact).toBe(0);
    button.remove();
  });

  it('ignores a handled press, a held key and anything under an overlay', () => {
    const handled = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    handled.preventDefault();
    window.dispatchEvent(handled);
    send(window, 'Enter', { repeat: true });
    send(window, 'Escape', { repeat: true });
    expect([ctx.calls.interact, ctx.calls.menu]).toEqual([0, 0]);
    ctx.blocked = true;
    send(window, 'Escape');
    expect(ctx.calls.menu).toBe(0);
  });

  it('walks, interacts and opens the menu from the gamepad', () => {
    const pad = { up: true, down: false, left: false, right: false, run: true, aPressed: true, bPressed: false, nav: null };
    ctx.input.applyPad(pad);
    expect([ctx.input.next(), ctx.input.isRunning(), ctx.calls.interact]).toEqual(['up', true, 1]);
    ctx.input.applyPad(null);
    expect([ctx.input.next(), ctx.input.isRunning()]).toEqual([null, false]);
  });
});
