/**
 * Integer arithmetic for the simulation. Only whole numbers and committed tables: the built-in
 * sine and arctangent may differ between browsers, and one different unit would make a recorded
 * run end differently elsewhere.
 */

/** Simulation ticks per second. */
export const TICK_RATE = 60;
/** Units per tile. */
export const TILE = 1024;
/** Units per pixel of the room art. */
export const ART_PX = 64;
/** Angles in a full turn: 0 = right, then clockwise (64 = down, because y grows downwards). */
export const TURN = 256;
/** What {@link sin256} and {@link cos256} give for 1. */
export const TRIG_ONE = 16384;

/** Longest side of a room in tiles. */
export const ROOM_MAX = 21;

const QUARTER = TURN / 4;
const HALF = TURN / 2;

/** Sine of the first quarter turn, × 16384. */
const SINE = new Int32Array([
  0, 402, 804, 1205, 1606, 2006, 2404, 2801, 3196, 3590, 3981, 4370, 4756, 5139, 5520, 5897, 6270,
  6639, 7005, 7366, 7723, 8076, 8423, 8765, 9102, 9434, 9760, 10080, 10394, 10702, 11003, 11297,
  11585, 11866, 12140, 12406, 12665, 12916, 13160, 13395, 13623, 13842, 14053, 14256, 14449, 14635,
  14811, 14978, 15137, 15286, 15426, 15557, 15679, 15791, 15893, 15986, 16069, 16143, 16207, 16261,
  16305, 16340, 16364, 16379, 16384,
]);

/** Angle whose tangent is i / 64, for the first eighth of a turn. */
const ARCTAN = new Int32Array([
  0, 1, 1, 2, 3, 3, 4, 4, 5, 6, 6, 7, 8, 8, 9, 9, 10, 11, 11, 12, 12, 13, 13, 14, 15, 15, 16, 16,
  17, 17, 18, 18, 19, 19, 20, 20, 21, 21, 22, 22, 23, 23, 24, 24, 25, 25, 25, 26, 26, 27, 27, 27,
  28, 28, 29, 29, 29, 30, 30, 30, 31, 31, 31, 32, 32,
]);

/** Sine × 16384; any whole angle is allowed, also a negative one. */
export function sin256(a: number): number {
  const half = a & (HALF - 1);
  const value = SINE[half <= QUARTER ? half : HALF - half]!;
  return (a & HALF) === 0 ? value : 0 - value;
}

/** Cosine × 16384. */
export function cos256(a: number): number {
  return sin256(a + QUARTER);
}

/** Direction of a vector, at most one step off. Exactly mirrored for mirrored vectors; 0 for (0, 0). */
export function headingOf(dx: number, dy: number): number {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const long = Math.max(ax, ay);
  if (long === 0) return 0;
  // Rounded to the nearest table entry: (2 × 64 × short + long) / (2 × long).
  const eighth = ARCTAN[idiv(2 * QUARTER * Math.min(ax, ay) + long, 2 * long)]!;
  const quarter = ax >= ay ? eighth : QUARTER - eighth;
  const half = dx >= 0 ? quarter : HALF - quarter;
  return (dy >= 0 ? half : TURN - half) & (TURN - 1);
}

/** Part of `speed` that goes along an axis, towards zero, so that left and right are equally fast. */
export function along(speed: number, trig: number): number {
  return idiv(speed * trig, TRIG_ONE);
}

/** Whole division towards zero, for results that fit 32 bits; never gives -0. */
export function idiv(a: number, b: number): number {
  return (a / b) | 0;
}

/** Largest whole number whose square is at most `n` (Newton, from above); 0 for `n` below 1. */
export function isqrt(n: number): number {
  if (n < 1) return 0;
  // A power of two that is at least the root.
  let root = 1 << ((33 - Math.clz32(n)) >> 1);
  for (;;) {
    const next = (root + idiv(n, root)) >> 1;
    if (next >= root) return root;
    root = next;
  }
}
