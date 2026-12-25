/**
 * What you want to do, as the one number per tick that the simulation reads. Keyboard, gamepad and
 * fingers all count at the same time; the one you used last decides which hints you see and whether
 * attack 1 fires by itself.
 */
import { signal } from '@angular/core';
import type { PadState } from '../../../core/input/gamepad';
import type { InputContext, InputPress } from '../../../core/input/input-hub';
import { headingOf } from '../../../game/rift/fixed';
import { DODGE, encodeInput } from '../../../game/rift/input';
import { STICK_DEAD, TouchInput } from './touch-input';

export type InputMode = 'keys' | 'pad' | 'touch';

type Way = readonly [x: number, y: number];

/* Keys in lower case, so that Caps Lock and Shift change nothing. */
const KEY_WAY: ReadonlyMap<string, Way> = new Map<string, Way>([
  ['w', [0, -1]],
  ['a', [-1, 0]],
  ['s', [0, 1]],
  ['d', [1, 0]],
  ['arrowup', [0, -1]],
  ['arrowleft', [-1, 0]],
  ['arrowdown', [0, 1]],
  ['arrowright', [1, 0]],
]);
const KEY_BUTTON: ReadonlyMap<string, number> = new Map([
  [' ', DODGE],
  ['j', 1],
  ['k', 2],
  ['l', 3],
  ['i', 4],
  ['1', 1],
  ['2', 2],
  ['3', 3],
  ['4', 4],
]);

/* Bits of `PadState.held`: B, A, X, Y, RB, and the d-pad in the order up, down, left, right. */
const PAD_BUTTONS = [1, 0, 2, 3, 5] as const;
const PAD_WAYS: readonly (readonly [bit: number, way: Way])[] = [
  [12, [0, -1]],
  [13, [0, 1]],
  [14, [-1, 0]],
  [15, [1, 0]],
];
export const PAD_START = 1 << 9;
/** Sticks never come to rest exactly in the middle. */
const PAD_DEAD = 0.25;
/** `headingOf` wants whole numbers. */
const FINE = 256;

const FIRST_ATTACK = 1 << 1;

export interface RiftInputHost {
  /** Whether there is a game to steer; otherwise the keys belong to the page. */
  live(): boolean;
  pause(): void;
}

export class RiftInput implements InputContext {
  readonly level = 'overworld';
  readonly mode = signal<InputMode>(firstMode());
  /** You have found out how to walk, so nobody has to tell you any more. */
  readonly walked = signal(false);
  /** Attack 1 fires by itself: always, never, or (null) only while you play with your fingers. */
  readonly autoAttack = signal<boolean | null>(null);
  readonly touch = new TouchInput((button) => this.tap(button));

  /** Keys that are down, and direction keys that went down since the last tick. */
  private readonly keys = new Set<string>();
  private readonly tappedKeys = new Set<string>();
  private padButtons = 0;
  private padWay: Way | null = null;
  /** What was down when the pad came to the game: a press for the menu is no attack. */
  private padStale = 0;
  private padAway = true;

  /** Buttons that went down since the simulation last heard of them. */
  private taps = 0;
  /** Buttons in the last tick. */
  private last = 0;

  constructor(private readonly host: RiftInputHost) {}

  active(): boolean {
    return this.host.live();
  }

  /* ----------------------------------------------------------- keyboard */

  press({ key, repeat }: InputPress): boolean {
    const name = key.toLowerCase();
    if (name === 'escape') {
      if (!repeat) this.host.pause();
      return true;
    }
    const button = KEY_BUTTON.get(name);
    const walks = KEY_WAY.has(name);
    if (button === undefined && !walks) return false;
    this.mode.set('keys');
    // Held since before a pause: walking and attacking go on, but nobody wants to roll again.
    if (this.keys.has(name) || (repeat && button === DODGE)) return true;
    this.keys.add(name);
    if (walks) this.tappedKeys.add(name);
    else this.tap(button!);
    return true;
  }

  releaseKey(key: string): void {
    this.keys.delete(key.toLowerCase());
  }

  /* ------------------------------------------------------------ gamepad */

  pad(state: PadState | null): boolean {
    if (!state) {
      this.dropPad();
      return false;
    }
    const down = state.held ?? 0;
    if (this.padAway) this.padStale = down;
    this.padAway = false;
    this.padStale &= down;
    const fresh = down & ~this.padStale;

    let buttons = 0;
    PAD_BUTTONS.forEach((bit, button) => {
      if (fresh & (1 << bit)) buttons |= 1 << button;
    });
    this.taps |= buttons & ~this.padButtons;
    this.padButtons = buttons;
    this.padWay = padWay(state, fresh);
    if (buttons || this.padWay) this.mode.set('pad');
    if (fresh & PAD_START) {
      // Counts once, however long it is held.
      this.padStale |= PAD_START;
      this.host.pause();
    }
    return true;
  }

  private dropPad(): void {
    this.padAway = true;
    this.padButtons = 0;
    this.padWay = null;
  }

  /* ----------------------------------------------------------- all three */

  /** Lets go of everything: the window is gone, or a menu has opened. */
  reset(): void {
    this.keys.clear();
    this.dropPad();
    this.touch.reset();
    this.settle();
  }

  /** Forgets presses nobody has acted on, for example those of a countdown. What is held stays. */
  settle(): void {
    this.taps = 0;
    this.tappedKeys.clear();
  }

  /** The input of the next tick. `foes`: whether there is anybody to attack. */
  read(foes: boolean): number {
    let held = this.padButtons | this.touch.buttons();
    for (const key of this.keys) {
      const button = KEY_BUTTON.get(key);
      if (button !== undefined) held |= 1 << button;
    }
    if (foes && (this.autoAttack() ?? this.mode() === 'touch')) held |= FIRST_ATTACK;

    // The simulation sees a press by its edge. A button that was down in the last tick needs one
    // tick without it first, or a quick second press would be lost.
    const again = this.taps & this.last;
    const now = (held | this.taps) & ~again;
    this.taps = again;
    this.last = now;

    const way = this.way();
    this.tappedKeys.clear();
    if (way) this.walked.set(true);
    return encodeInput({
      angle: way ? headingOf(Math.round(way[0] * FINE), Math.round(way[1] * FINE)) : 0,
      moving: way !== null,
      dodge: (now & (1 << DODGE)) !== 0,
      attacks: now >> 1,
    });
  }

  private tap(button: number): void {
    this.taps |= 1 << button;
  }

  /** Where you want to go: the thumb first, then the pad, then the keys. */
  private way(): Way | null {
    const stick = this.touch.stick();
    if (stick && Math.hypot(stick.dx, stick.dy) > STICK_DEAD) return [stick.dx, stick.dy];
    if (this.padWay) return this.padWay;
    let x = 0;
    let y = 0;
    for (const key of new Set([...this.keys, ...this.tappedKeys])) {
      const [dx, dy] = KEY_WAY.get(key) ?? [0, 0];
      x += dx;
      y += dy;
    }
    // W and the arrow up together are one direction, not two.
    return x || y ? [Math.sign(x), Math.sign(y)] : null;
  }
}

function padWay({ ax = 0, ay = 0 }: PadState, buttons: number): Way | null {
  if (Math.hypot(ax, ay) > PAD_DEAD) return [ax, ay];
  let x = 0;
  let y = 0;
  for (const [bit, [dx, dy]] of PAD_WAYS) {
    if (!(buttons & (1 << bit))) continue;
    x += dx;
    y += dy;
  }
  return x || y ? [x, y] : null;
}

/** Before anybody has touched anything: fingers on a phone, keys elsewhere. */
function firstMode(): InputMode {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return coarse ? 'touch' : 'keys';
}
