/** Directions, distances and walls for attacks. */
import { TILE, TRIG_ONE, along, cos256, idiv, sin256 } from './fixed';
import { typeCode } from './codes';
import type { RoomSpec } from './types';

/** The part of a vector that goes along a direction. */
export function forward(dx: number, dy: number, heading: number): number {
  return idiv(dx * cos256(heading) + dy * sin256(heading), TRIG_ONE);
}

/** The part to the right of it. */
export function sideways(dx: number, dy: number, heading: number): number {
  return idiv(dy * cos256(heading) - dx * sin256(heading), TRIG_ONE);
}

/** From `b` to `a` the short way, -128 to 127. */
export function angleBetween(a: number, b: number): number {
  return ((a - b + 128) & 255) - 128;
}

export function isWall(room: RoomSpec, x: number, y: number): boolean {
  const column = x >> 10;
  const row = y >> 10;
  if (column < 0 || row < 0 || column >= room.w || row >= room.h) return true;
  return room.solid[row * room.w + column] !== 0;
}

/** Lanes come in quarter tiles, because the picture draws every length once. */
export const LENGTH_STEP = TILE / 4;
/** Ghost attacks go through walls. */
export const GHOST = typeCode('ghost');

/** How far an attack of a type (its code) gets before it runs into a wall, at most `length`. */
export function clearLength(
  room: RoomSpec,
  x: number,
  y: number,
  heading: number,
  length: number,
  type: number,
): number {
  if (type === GHOST) return length;
  const step = LENGTH_STEP / 2;
  const cos = cos256(heading);
  const sin = sin256(heading);
  let free = 0;
  while (free < length && !isWall(room, x + along(free + step, cos), y + along(free + step, sin))) {
    free += step;
  }
  // Rounded up, so that a foe that leans on the wall is hit too.
  return Math.min(length, idiv(free + LENGTH_STEP - 1, LENGTH_STEP) * LENGTH_STEP);
}
