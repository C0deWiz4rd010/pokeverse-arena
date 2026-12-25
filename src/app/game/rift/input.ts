/** What the player does in one tick, as one number, and the memory for presses that came early. */
import { H } from './layout';

const ANGLE_MASK = 0xff;
const MOVING = 1 << 8;
/** The five buttons follow each other: dodge, then attacks 1–4. Bits 14 and 15 are reserved. */
const FIRST_BUTTON = 9;
const BUTTONS = 5;
const USED = (1 << (FIRST_BUTTON + BUTTONS)) - 1;

/** Number of the dodge button; attack `i` (1–4) is button `i`. */
export const DODGE = 0;

/** A press still counts this many ticks later. */
export const BUFFER_TICKS = 8;
/** `bufferT` holds one countdown per button, 4 bits each, so no press prolongs another. */
const COUNT_BITS = 4;
const COUNT_MASK = (1 << COUNT_BITS) - 1;

export interface InputParts {
  /** 0–255, see `fixed.ts`; counts only while `moving`. */
  angle: number;
  moving: boolean;
  dodge: boolean;
  /** Bit 0 = attack 1 … bit 3 = attack 4. */
  attacks: number;
}

/** Inputs with the number of ticks each was held; for tests only. */
export type InputLog = readonly (readonly [input: number, ticks: number])[];

export function encodeInput(p: InputParts): number {
  return (
    (p.angle & ANGLE_MASK) |
    (p.moving ? MOVING : 0) |
    (p.dodge ? 1 << FIRST_BUTTON : 0) |
    ((p.attacks & 0xf) << (FIRST_BUTTON + 1))
  );
}

export function decodeInput(i: number): InputParts {
  return {
    angle: angleOf(i),
    moving: isMoving(i),
    dodge: ((i >> FIRST_BUTTON) & 1) === 1,
    attacks: (i >> (FIRST_BUTTON + 1)) & 0xf,
  };
}

export function isMoving(input: number): boolean {
  return (input & MOVING) !== 0;
}

export function angleOf(input: number): number {
  return input & ANGLE_MASK;
}

/** First part of a tick: finds new presses, remembers them and forgets the ones that are too old. */
export function readInput(h: Int32Array, input: number): void {
  const now = input & USED;
  const pressed = (now & ~h[H.prevInput]!) >> FIRST_BUTTON;
  let waiting = h[H.bufferBits]!;
  let counts = h[H.bufferT]!;
  for (let button = 0; button < BUTTONS; button++) {
    const bit = 1 << button;
    const shift = button * COUNT_BITS;
    if (pressed & bit) {
      waiting |= bit;
      counts = (counts & ~(COUNT_MASK << shift)) | (BUFFER_TICKS << shift);
    } else if (waiting & bit) {
      if ((counts >> shift) & COUNT_MASK) counts -= 1 << shift;
      else waiting &= ~bit;
    }
  }
  h[H.prevInput] = now;
  h[H.bufferBits] = waiting;
  h[H.bufferT] = counts;
}

/** Whether the button is down in this input. */
export function isHeld(input: number, button: number): boolean {
  return ((input >> (FIRST_BUTTON + button)) & 1) === 1;
}

/** Whether a press of the button is waiting to be acted on. */
export function isWaiting(h: Int32Array, button: number): boolean {
  return ((h[H.bufferBits]! >> button) & 1) === 1;
}

/** The press has been acted on. */
export function clearPress(h: Int32Array, button: number): void {
  h[H.bufferBits] = h[H.bufferBits]! & ~(1 << button);
  h[H.bufferT] = h[H.bufferT]! & ~(COUNT_MASK << (button * COUNT_BITS));
}
