import { afterEach, describe, expect, it } from 'vitest';
import { InputHub, type InputContext, type InputLevel, type InputPress } from './input-hub';

describe('InputHub', () => {
  const cleanup: (() => void)[] = [];
  afterEach(() => cleanup.splice(0).forEach((fn) => fn()));

  function setup() {
    let overlay = false;
    const hub = new InputHub(() => overlay);
    const log: string[] = [];
    const add = (level: InputLevel, extra: Partial<InputContext> = {}) => {
      const off = hub.push({
        level,
        press: (p: InputPress) => {
          log.push(`${level} ${p.action ?? p.key}`);
          return true;
        },
        release: (a) => log.push(`${level} -${a}`),
        ...extra,
      });
      cleanup.push(off);
      return off;
    };
    const key = (k: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) => {
      const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
      target.dispatchEvent(e);
      return e;
    };
    return { hub, log, add, key, overlay: (v: boolean) => (overlay = v) };
  }

  it('gives a press to the highest layer only, whatever the registration order', () => {
    const { add, key, log } = setup();
    const offBattle = add('battle');
    add('overworld');
    add('dialogue');
    expect(key('Enter').defaultPrevented).toBe(true);
    offBattle();
    key('Escape');
    expect(log).toEqual(['battle confirm', 'dialogue cancel']);
  });

  it('gives an open app overlay everything, even one that closes on that very key', () => {
    const ctx = setup();
    ctx.add('menu');
    ctx.overlay(true);
    expect(ctx.key('Escape').defaultPrevented).toBe(false);
    expect(ctx.hub.level()).toBe('overlay');
    expect(ctx.hub.touch('confirm')).toBe(false);
    const panel = document.createElement('div');
    panel.addEventListener('keydown', () => ctx.overlay(false));
    document.body.appendChild(panel);
    cleanup.push(() => panel.remove());
    ctx.key('Escape', {}, panel);
    expect(ctx.log).toEqual([]);
    ctx.key('Escape');
    expect(ctx.log).toEqual(['menu cancel']);
  });

  it('skips an inactive layer', () => {
    const { add, key, log } = setup();
    add('overworld');
    add('dialogue', { active: () => false });
    key('z');
    expect(log).toEqual(['overworld confirm']);
  });

  it('leaves shortcuts, text fields, focused controls and handled keys alone', () => {
    const { add, key, log } = setup();
    add('overworld');
    const field = document.createElement('input');
    const button = document.createElement('button');
    document.body.append(field, button);
    cleanup.push(() => (field.remove(), button.remove()));
    key('d', { ctrlKey: true });
    key('z', {}, field);
    key('Enter', {}, button);
    key(' ', {}, button);
    const handled = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    handled.preventDefault();
    document.body.dispatchEvent(handled);
    expect(log).toEqual([]);
    key('z', {}, button);
    expect(log).toEqual(['overworld confirm']);
  });

  it('tells every layer about releases and tracks Shift', () => {
    const { hub, add, key, log } = setup();
    add('overworld');
    add('menu');
    key('Shift', { shiftKey: true });
    expect(hub.running).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowUp' }));
    expect(hub.running).toBe(false);
    expect(log.slice(-2)).toEqual(['overworld -up', 'menu -up']);
  });

  it('hands the pad to the top layer and tells the others to let go', () => {
    const { hub, add, log } = setup();
    const pad = {
      up: true,
      down: false,
      left: false,
      right: false,
      run: false,
      aPressed: false,
      bPressed: false,
      nav: null,
    };
    add('overworld', { pad: (s) => (log.push(s ? 'walk' : 'let go'), !!s) });
    expect(hub.pad(pad)).toBe(true);
    add('battle');
    expect(hub.pad(pad)).toBe(false);
    expect(log).toEqual(['walk', 'let go']);
  });

  it('stops listening once the last layer is gone', () => {
    const { add, key, log } = setup();
    const off = add('menu');
    off();
    off();
    key('Escape');
    expect(log).toEqual([]);
  });
});
