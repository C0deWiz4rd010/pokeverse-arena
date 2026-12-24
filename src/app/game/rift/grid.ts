/**
 * Broad phase: foes sorted into squares of 2 × 2 tiles, so that a question about a place only looks
 * at the squares in range: at most 3 × 3 for anything within 2 tiles, which is more than two bosses
 * need to touch.
 *
 * The arrays are shared by all worlds. They are scratch: fill the grid, ask, forget. Whoever asks
 * after foes have moved fills it again.
 */
import { ROOM_MAX } from './fixed';
import { FOE_CAP, type World } from './layout';
import type { RoomSpec } from './types';

/** Units per square, as a shift. */
const CELL_BITS = 11;
const SIDE_MAX = (ROOM_MAX + 1) >> 1;

/** `start[c]` to `start[c + 1]` are the places of square `c` in `sorted`. */
const start = new Int32Array(SIDE_MAX * SIDE_MAX + 1);
const sorted = new Int32Array(FOE_CAP);
const cellOf = new Int32Array(FOE_CAP);
let columns = 0;
let rows = 0;

/** Counting sort of all living foes by square; within a square the lower index comes first. */
export function fillGrid(room: RoomSpec, foe: World['foe']): void {
  columns = (room.w + 1) >> 1;
  rows = (room.h + 1) >> 1;
  start.fill(0);
  for (let i = 0; i < FOE_CAP; i++) {
    if (foe.kind[i] === 0) continue;
    const cell = (foe.y[i]! >> CELL_BITS) * columns + (foe.x[i]! >> CELL_BITS);
    cellOf[i] = cell;
    start[cell] = start[cell]! + 1;
  }
  let end = 0;
  for (let cell = 0; cell <= columns * rows; cell++) {
    end += start[cell]!;
    start[cell] = end;
  }
  // From the last foe down, so that `start` ends at the beginning of each square.
  for (let i = FOE_CAP - 1; i >= 0; i--) {
    if (foe.kind[i] === 0) continue;
    const cell = cellOf[i]!;
    const place = start[cell]! - 1;
    start[cell] = place;
    sorted[place] = i;
  }
}

/**
 * Writes all foes whose middle is at most `range` away along each axis to `out`, and some more, and
 * returns how many there are. Not in order of their index: where the first one counts, look for the
 * lowest.
 */
export function nearFoes(x: number, y: number, range: number, out: Int32Array): number {
  const left = Math.max(0, (x - range) >> CELL_BITS);
  const right = Math.min(columns - 1, (x + range) >> CELL_BITS);
  const bottom = Math.min(rows - 1, (y + range) >> CELL_BITS);
  let count = 0;
  for (let r = Math.max(0, (y - range) >> CELL_BITS); r <= bottom; r++) {
    // The squares of a row lie next to each other in `sorted`.
    const end = start[r * columns + right + 1]!;
    for (let n = start[r * columns + left]!; n < end; n++) out[count++] = sorted[n]!;
  }
  return count;
}
