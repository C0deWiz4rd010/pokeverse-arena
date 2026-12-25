import type { PadState } from '../../../core/input/gamepad';
import { InputHub } from '../../../core/input/input-hub';
import { decodeInput } from '../../../game/rift/input';
import { PAD_START, RiftInput } from './rift-input';
import { STICK_DEAD } from './touch-input';

const ZONE = { left: 0, top: 300, right: 170, bottom: 640 };
const ATTACK_1 = 1;

describe('RiftInput', () => {
  let stops: (() => void)[];
  beforeEach(() => (stops = []));
  afterEach(() => stops.forEach((stop) => stop()));

  function setup() {
    const state = { live: true, pauses: 0 };
    const input = new RiftInput({ live: () => state.live, pause: () => state.pauses++ });
    const hub = new InputHub();
    stops.push(hub.push(input));
    const key = (type: 'keydown' | 'keyup', name: string, init: KeyboardEventInit = {}) => {
      const e = new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true, ...init });
      document.body.dispatchEvent(e);
      return e;
    };
    const down = (name: string, init?: KeyboardEventInit) => key('keydown', name, init);
    const up = (name: string, init?: KeyboardEventInit) => key('keyup', name, init);
    const read = (foes = false) => decodeInput(input.read(foes));
    return { input, hub, state, down, up, read };
  }

  const pad = (held: readonly number[] = [], ax = 0, ay = 0): PadState => ({
    up: false,
    down: false,
    left: false,
    right: false,
    run: false,
    aPressed: false,
    bPressed: false,
    nav: null,
    ax,
    ay,
    held: held.reduce((mask, button) => mask | (1 << button), 0),
  });

  describe('keyboard', () => {
    it('walks with WASD and the arrows, also between two directions', () => {
      const { down, up, read } = setup();
      expect(read().moving).toBe(false);
      down('d');
      expect(read()).toMatchObject({ moving: true, angle: 0 });
      down('ArrowDown');
      expect(read()).toMatchObject({ moving: true, angle: 32 });
      up('d');
      expect(read()).toMatchObject({ moving: true, angle: 64 });
      down('w');
      expect(read().moving).toBe(false);
    });

    it('counts the same direction on two keys once', () => {
      const { down, read } = setup();
      for (const key of ['w', 'ArrowUp', 'd']) down(key);
      expect(read().angle).toBe(256 - 32);
    });

    it.each([
      ['j', 1],
      ['k', 2],
      ['l', 4],
      ['i', 8],
      ['1', 1],
      ['2', 2],
      ['3', 4],
      ['4', 8],
    ])('attacks with %s for as long as it is held', (name, attacks) => {
      const { down, up, read } = setup();
      expect(down(name).defaultPrevented).toBe(true);
      expect([read().attacks, read().attacks]).toEqual([attacks, attacks]);
      up(name);
      expect(read().attacks).toBe(0);
    });

    it('holds an attack until both of its keys are up', () => {
      const { down, up, read } = setup();
      down('j');
      down('1');
      up('1');
      expect(read().attacks).toBe(ATTACK_1);
      up('j');
      expect(read().attacks).toBe(0);
    });

    it('lets go of a key that has another name with Shift or Caps Lock', () => {
      const { down, up, read } = setup();
      down('1', { code: 'Digit1' });
      down('d', { code: 'KeyD' });
      expect(read()).toMatchObject({ moving: true, attacks: ATTACK_1 });
      up('!', { code: 'Digit1', shiftKey: true });
      up('D', { code: 'KeyD', shiftKey: true });
      expect(read()).toMatchObject({ moving: false, attacks: 0 });
      down('A', { code: 'KeyA' });
      expect(read()).toMatchObject({ moving: true, angle: 128 });
    });

    it('pauses with Escape, once per press', () => {
      const { down, state } = setup();
      down('Escape');
      down('Escape', { repeat: true });
      expect(state.pauses).toBe(1);
    });

    it('leaves other keys alone, and all of them when there is no game', () => {
      const { down, read, state } = setup();
      expect(down('Enter').defaultPrevented).toBe(false);
      expect(down('m').defaultPrevented).toBe(false);
      state.live = false;
      expect(down('ArrowDown').defaultPrevented).toBe(false);
      expect(down('Escape').defaultPrevented).toBe(false);
      expect(state.pauses).toBe(0);
      expect(read()).toMatchObject({ moving: false, attacks: 0 });
    });
  });

  describe('tap and hold', () => {
    it('does not lose a tap that is over before the next tick', () => {
      const { down, up, read } = setup();
      down(' ');
      up(' ');
      down('k');
      up('k');
      expect(read()).toMatchObject({ dodge: true, attacks: 2 });
      expect(read()).toMatchObject({ dodge: false, attacks: 0 });
    });

    it('makes two presses out of a quick second one', () => {
      const { down, up, read } = setup();
      down('k');
      expect(read().attacks).toBe(2);
      up('k');
      down('k');
      // One tick without it, because the simulation only sees edges.
      expect([read().attacks, read().attacks, read().attacks]).toEqual([0, 2, 2]);
    });

    it('rolls once per press, and not again because the key repeats', () => {
      const { input, down, read } = setup();
      down(' ');
      expect([read().dodge, read().dodge]).toEqual([true, true]);
      input.reset();
      down(' ', { repeat: true });
      down('d', { repeat: true });
      expect(read()).toMatchObject({ dodge: false, moving: true });
    });

    it('rolls where the keys pointed, even when all were only tapped', () => {
      const { down, up, read } = setup();
      down('a');
      down(' ');
      up(' ');
      up('a');
      expect(read()).toMatchObject({ dodge: true, moving: true, angle: 128 });
      expect(read()).toMatchObject({ dodge: false, moving: false });
    });

    it('rolls without a direction when nobody walks', () => {
      const { down, read } = setup();
      down(' ');
      expect(read()).toMatchObject({ dodge: true, moving: false });
    });

    it('forgets presses of a countdown but not what is still held', () => {
      const { input, down, up, read } = setup();
      down(' ');
      up(' ');
      down('d');
      down('j');
      input.settle();
      expect(read()).toMatchObject({ dodge: false, moving: true, attacks: ATTACK_1 });
    });
  });

  describe('gamepad', () => {
    it('knows A, X, Y, RB for the attacks and B for the dodge', () => {
      const { input, hub, read } = setup();
      hub.pad(pad());
      const seen = [0, 2, 3, 5, 1].map((button) => {
        hub.pad(pad([button]));
        const { attacks, dodge } = read();
        hub.pad(pad());
        read();
        return dodge ? 'dodge' : attacks;
      });
      expect(seen).toEqual([1, 2, 4, 8, 'dodge']);
      expect(input.mode()).toBe('pad');
    });

    it('walks with the stick beyond its dead zone and with the d-pad', () => {
      const { input, hub, read } = setup();
      hub.pad(pad([], 0.2, -0.1));
      expect(read().moving).toBe(false);
      expect(input.mode()).toBe('keys');
      hub.pad(pad([], 0.3, 0.3));
      expect(read()).toMatchObject({ moving: true, angle: 32 });
      hub.pad(pad([12, 14]));
      expect(read()).toMatchObject({ moving: true, angle: 128 + 32 });
      hub.pad(pad());
      expect(read().moving).toBe(false);
    });

    it('takes no button that was pressed for a menu', () => {
      const { hub, read, state } = setup();
      hub.pad(pad([0, 9]));
      expect(read().attacks).toBe(0);
      hub.pad(pad([0, 3]));
      expect(read().attacks).toBe(4);
      hub.pad(pad());
      hub.pad(pad([0]));
      expect(read().attacks).toBe(ATTACK_1);
      expect(state.pauses).toBe(0);
    });

    it('pauses with Start, once per press', () => {
      const { hub, state } = setup();
      hub.pad(pad());
      for (let n = 0; n < 3; n++) hub.pad({ ...pad(), held: PAD_START });
      expect(state.pauses).toBe(1);
      hub.pad(pad());
      hub.pad({ ...pad(), held: PAD_START });
      expect(state.pauses).toBe(2);
    });

    it('lets go when it is unplugged', () => {
      const { hub, read } = setup();
      hub.pad(pad());
      hub.pad(pad([0], 1, 0));
      hub.pad(null);
      read();
      expect(read()).toMatchObject({ moving: false, attacks: 0 });
    });
  });

  describe('fingers', () => {
    it('only rests in the dead zone', () => {
      const { input, read } = setup();
      input.touch.grab(1, 80, 500, ZONE);
      input.touch.move(1, 80 + STICK_DEAD, 500);
      expect(read().moving).toBe(false);
      input.touch.move(1, 80, 500 - STICK_DEAD - 1);
      expect(read()).toMatchObject({ moving: true, angle: 192 });
    });

    it('walks and attacks with two at once, and a tap is enough', () => {
      const { input, read } = setup();
      input.touch.grab(1, 80, 500, ZONE);
      input.touch.move(1, 40, 500);
      input.touch.press(2, 0);
      input.touch.release(2);
      input.touch.press(3, 4);
      expect(read()).toEqual({ moving: true, angle: 128, dodge: true, attacks: 8 });
      expect(read()).toEqual({ moving: true, angle: 128, dodge: false, attacks: 8 });
    });
  });

  describe('all together', () => {
    it('adds up the buttons and lets the thumb steer before pad and keys', () => {
      const { input, hub, down, read } = setup();
      down('j');
      down('d');
      hub.pad(pad());
      hub.pad(pad([2], 0, 1));
      expect(read()).toMatchObject({ angle: 64, attacks: 3 });
      input.touch.press(1, 3);
      input.touch.grab(2, 80, 500, ZONE);
      input.touch.move(2, 80, 440);
      expect(read()).toMatchObject({ angle: 192, attacks: 7 });
    });

    it('fires attack 1 by itself for fingers only, and only at somebody', () => {
      const { input, down, read } = setup();
      expect(read(true).attacks).toBe(0);
      input.mode.set('touch');
      expect([read(true).attacks, read(true).attacks]).toEqual([ATTACK_1, ATTACK_1]);
      expect(read(false).attacks).toBe(0);
      down('d');
      expect(read(true).attacks).toBe(0);
      input.autoAttack.set(true);
      expect(read(true).attacks).toBe(ATTACK_1);
      input.mode.set('touch');
      input.autoAttack.set(false);
      expect(read(true).attacks).toBe(0);
    });

    it('starts with fingers on a phone', () => {
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));
      expect(setup().input.mode()).toBe('touch');
    });

    it('stops telling you how to walk once you do', () => {
      const { input, down, read } = setup();
      read();
      expect(input.walked()).toBe(false);
      down('d');
      read();
      expect(input.walked()).toBe(true);
    });

    it('lets go of everything with the window', () => {
      const { input, hub, down, read } = setup();
      down('d');
      down('j');
      down(' ');
      hub.pad(pad());
      hub.pad(pad([2], 1, 0));
      input.touch.press(1, 4);
      input.touch.grab(2, 80, 500, ZONE);
      input.touch.move(2, 80, 440);
      window.dispatchEvent(new Event('blur'));
      expect(read()).toEqual({ angle: 0, moving: false, dodge: false, attacks: 0 });
      // The pad tells its state again and again; what is still down counts after it was let go.
      hub.pad(pad([2], 1, 0));
      expect(read()).toMatchObject({ moving: true, attacks: 0 });
    });
  });
});
