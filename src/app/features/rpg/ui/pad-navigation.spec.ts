import { afterEach, describe, expect, it } from 'vitest';
import type { PadState } from '../../../core/input/gamepad';
import { drivePadLayer } from './pad-navigation';

const state = (part: Partial<PadState>): PadState => ({
  up: false,
  down: false,
  left: false,
  right: false,
  run: false,
  aPressed: false,
  bPressed: false,
  nav: null,
  ...part,
});

describe('drivePadLayer', () => {
  const root = document.createElement('div');
  afterEach(() => root.remove());

  function mount(html: string): string[] {
    const log: string[] = [];
    root.innerHTML = html;
    document.body.appendChild(root);
    root.querySelectorAll<HTMLElement>('[id]').forEach((el) => {
      el.addEventListener('click', () => log.push(el.id));
    });
    return log;
  }

  it('moves focus between controls, skipping disabled ones, and activates with A', () => {
    const log = mount(
      '<div class="shop"><button id="a">a</button><button disabled>x</button><button id="b">b</button></div>',
    );
    drivePadLayer(root, 'shop', state({ aPressed: true }), () => undefined);
    expect(log).toEqual([]);
    expect(document.activeElement?.id).toBe('a');
    drivePadLayer(root, 'shop', state({ nav: 'down' }), () => undefined);
    expect(document.activeElement?.id).toBe('b');
    drivePadLayer(root, 'shop', state({ aPressed: true }), () => undefined);
    expect(log).toEqual(['b']);
  });

  it('B goes back first, then closes the menu', () => {
    let closed = 0;
    const log = mount('<div class="fm"><button id="cancel" data-pad-back>x</button></div>');
    drivePadLayer(root, 'menu', state({ bPressed: true }), () => closed++);
    expect([log, closed]).toEqual([['cancel'], 0]);
    mount('<div class="fm"><button>x</button></div>');
    drivePadLayer(root, 'menu', state({ bPressed: true }), () => closed++);
    expect(closed).toBe(1);
  });

  it('advances an open dialogue box on A', () => {
    const log = mount('<div class="dbox" id="box">text</div>');
    drivePadLayer(root, 'dialogue', state({ aPressed: true }), () => undefined);
    expect(log).toEqual(['box']);
  });
});
