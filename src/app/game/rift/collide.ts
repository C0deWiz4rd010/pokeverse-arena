/** Circles against walls and against each other. */
import { TILE, along, cos256, idiv, isqrt, sin256 } from './fixed';
import { fillGrid, nearFoes } from './grid';
import { FOE_CAP, KIND, type World } from './layout';
import type { RoomSpec } from './types';

export const HERO_RADIUS = 300;
const SMALL_RADIUS = 320;
const GUARD_RADIUS = 480;
const BOSS_RADIUS = 900;

/** Radius by the foe column `kind`. */
export const FOE_RADIUS = new Int32Array(Object.keys(KIND).length + 1).fill(SMALL_RADIUS);
FOE_RADIUS[0] = 0;
FOE_RADIUS[KIND.guard] = GUARD_RADIUS;
FOE_RADIUS[KIND.snorlax] = BOSS_RADIUS;
FOE_RADIUS[KIND.steelix] = BOSS_RADIUS;
FOE_RADIUS[KIND.giratina] = BOSS_RADIUS;

/** Foes are pushed apart by at most this much per tick. */
export const PUSH_MAX = 64;

/** `x >> TILE_BITS` is the tile of a coordinate, also left of the room. */
const TILE_BITS = 10;

/* -------------------------------------------------------------------- walls */

/**
 * The corner that stopped the last {@link reach}: its place, and to which side of it (-1 or 1 on
 * both axes) the floor lies. `atCorner` is false for a flat wall and for two corners at once, which
 * leave no way around. Further results of a function that must not allocate; read directly after
 * the call.
 */
let atCorner = false;
let cornerX = 0;
let cornerY = 0;
let outX = 0;
let outY = 0;

/** `a` runs along the axis of the movement, `b` across; `down` = the movement is along y. */
function isSolid(room: RoomSpec, a: number, b: number, down: boolean): boolean {
  const column = down ? b : a;
  const row = down ? a : b;
  if (column < 0 || row < 0 || column >= room.w || row >= room.h) return true;
  return room.solid[row * room.w + column] !== 0;
}

/** Distance along the axis at which a circle touches a corner `gap` beside its middle, rounded up. */
function touching(r: number, gap: number): number {
  const square = r * r - gap * gap;
  const root = isqrt(square);
  return root * root < square ? root + 1 : root;
}

/**
 * How far a circle gets along one axis: `pos` is its place on it, `side` on the other one. A circle
 * that starts clear of all walls ends clear of them, to the unit, however long the step.
 */
function reach(
  room: RoomSpec,
  pos: number,
  side: number,
  step: number,
  r: number,
  down: boolean,
): number {
  atCorner = false;
  if (step === 0) return pos;
  const dir = step > 0 ? 1 : -1;
  const goal = pos + step;
  const first = pos >> TILE_BITS;
  const last = (goal + dir * r) >> TILE_BITS;
  let to = goal;
  for (let b = (side - r) >> TILE_BITS; b <= (side + r) >> TILE_BITS; b++) {
    const near = b * TILE;
    const far = near + TILE;
    const gap = side < near ? near - side : side > far ? side - far : 0;
    if (gap >= r) continue;
    for (let a = first; (last - a) * dir >= 0; a += dir) {
      if (!isSolid(room, a, b, down)) continue;
      const edge = dir > 0 ? a * TILE : (a + 1) * TILE;
      const stop = edge - dir * touching(r, gap);
      if ((to - stop) * dir > 0) {
        to = stop;
        atCorner = gap > 0;
        const beside = side < near ? near : far;
        const away = side < near ? -1 : 1;
        cornerX = down ? beside : edge;
        cornerY = down ? edge : beside;
        outX = down ? away : -dir;
        outY = down ? -dir : away;
      } else if (to === stop) {
        atCorner = false;
      }
      break;
    }
  }
  return to;
}

/** Results of {@link slide}: the place, and to which side of the corner the push leans (0 = none). */
let slidX = 0;
let slidY = 0;
let lean = 0;

/** `value` cut to at most `limit` in both directions. */
function within(value: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, value));
}

/** `v` out of a vector of length `length`, once that is stretched to `r`; to the nearest unit. */
function stretched(v: number, r: number, length: number): number {
  return idiv(2 * v * r + Math.sign(v) * length, 2 * length);
}

/**
 * Leads a circle around the corner that stopped the last {@link reach}: it goes where the whole
 * step would end and from there straight out of the wall. So one tick does all of it, and the next
 * one starts touching the corner instead of running into it again.
 *
 * Says whether the circle may go there. Two rules keep it from ever swinging back under the same
 * push: it only gets further to the side it leans to, and never moves against the push.
 */
function slide(room: RoomSpec, x0: number, y0: number, dx: number, dy: number, r: number): boolean {
  const ox = outX;
  const oy = outY;
  lean = Math.sign(dx * (y0 - cornerY) - dy * (x0 - cornerX));

  const goalX = x0 + dx - cornerX;
  const goalY = y0 + dy - cornerY;
  // From the wall to the goal; next to a flat side of the tile it is that side that counts.
  const fromX = goalX * ox > 0 ? goalX : 0;
  const fromY = goalY * oy > 0 ? goalY : 0;
  let mx = dx;
  let my = dy;
  const square = fromX * fromX + fromY * fromY;
  if (square === 0) return false;
  if (square < r * r) {
    const length = isqrt(square);
    // The shorter part is rounded, the longer one follows from it: touching, to the unit.
    if (Math.abs(fromX) < Math.abs(fromY)) {
      const toX = stretched(fromX, r, length);
      mx += toX - fromX;
      my += oy * touching(r, toX) - fromY;
    } else {
      const toY = stretched(fromY, r, length);
      mx += ox * touching(r, toY) - fromX;
      my += toY - fromY;
    }
  }

  // Away from the corner first: that makes room for the rest, so it is also what a step that got
  // too long keeps.
  const allowed = dx * dx + dy * dy;
  const tooLong = mx * mx + my * my > allowed;
  if (mx * ox > 0) {
    if (tooLong) {
      mx = within(mx, isqrt(allowed));
      my = within(my, isqrt(allowed - mx * mx));
    }
    slidX = reach(room, x0, y0, mx, r, false);
    slidY = reach(room, y0, slidX, my, r, true);
  } else {
    if (tooLong) {
      my = within(my, isqrt(allowed));
      mx = within(mx, isqrt(allowed - my * my));
    }
    slidY = reach(room, y0, x0, my, r, true);
    slidX = reach(room, x0, slidY, mx, r, false);
  }

  const wentX = slidX - x0;
  const wentY = slidY - y0;
  if ((dx * wentY - dy * wentX) * lean <= 0) return false;
  const forward = dx * wentX + dy * wentY;
  // Straight sideways is fine around one corner, but between two it could go on for ever.
  return forward > 0 || (forward === 0 && wentX === mx && wentY === my);
}

/**
 * Moves the circle at (`xs[xi]`, `ys[yi]`), first along x, then along y, and around a corner in its
 * way. It never moves further than the step is long.
 */
export function moveCircle(
  room: RoomSpec,
  xs: Int32Array,
  xi: number,
  ys: Int32Array,
  yi: number,
  dx: number,
  dy: number,
  r: number,
): void {
  const x0 = xs[xi]!;
  const y0 = ys[yi]!;
  lean = 0;
  let x = reach(room, x0, y0, dx, r, false);
  const cornerFirst = atCorner;
  let around = cornerFirst && slide(room, x0, y0, dx, dy, r);
  let y = y0;
  if (!around) {
    y = reach(room, y0, x, dy, r, true);
    around = !cornerFirst && atCorner && slide(room, x0, y0, dx, dy, r);
  }
  if (around) {
    x = slidX;
    y = slidY;
  } else if ((dx * (y - y0) - dy * (x - x0)) * lean < 0) {
    // What is left of the step would undo the way around: better wait here.
    return;
  }
  xs[xi] = x;
  ys[yi] = y;
}

/* --------------------------------------------------------------- foes apart */

/** Scratch, filled anew in every call. */
const near = new Int32Array(FOE_CAP);
const pushX = new Int32Array(FOE_CAP);
const pushY = new Int32Array(FOE_CAP);
/** Sums beyond this are cut before they are squared. */
export const SUM_MAX = 4 * TILE;

/**
 * Pushes overlapping foes apart, each by half the overlap. All pushes are worked out before the
 * first foe moves, so the result does not depend on the order. Walls hold.
 */
export function separateFoes(w: World): void {
  const { foe, room } = w;
  fillGrid(room, foe);
  pushX.fill(0);
  pushY.fill(0);
  let widest = 0;
  for (let i = 0; i < FOE_CAP; i++) widest = Math.max(widest, FOE_RADIUS[foe.kind[i]!]!);
  for (let i = 0; i < FOE_CAP; i++) if (foe.kind[i] !== 0) pushNeighbours(w, i, widest);
  for (let i = 0; i < FOE_CAP; i++) {
    let dx = pushX[i]!;
    let dy = pushY[i]!;
    if (dx === 0 && dy === 0) continue;
    dx = Math.max(-SUM_MAX, Math.min(SUM_MAX, dx));
    dy = Math.max(-SUM_MAX, Math.min(SUM_MAX, dy));
    const square = dx * dx + dy * dy;
    if (square > PUSH_MAX * PUSH_MAX) {
      const length = isqrt(square) + 1;
      dx = idiv(dx * PUSH_MAX, length);
      dy = idiv(dy * PUSH_MAX, length);
    }
    moveCircle(room, foe.x, i, foe.y, i, dx, dy, FOE_RADIUS[foe.kind[i]!]!);
  }
}

/** Adds up the pushes between foe `i` and those after it; no foe is larger than `widest`. */
function pushNeighbours({ foe }: World, i: number, widest: number): void {
  const x = foe.x[i]!;
  const y = foe.y[i]!;
  const r = FOE_RADIUS[foe.kind[i]!]!;
  const count = nearFoes(x, y, r + widest, near);
  for (let n = 0; n < count; n++) {
    const j = near[n]!;
    if (j <= i) continue;
    const dx = x - foe.x[j]!;
    const dy = y - foe.y[j]!;
    const apart = r + FOE_RADIUS[foe.kind[j]!]!;
    const square = dx * dx + dy * dy;
    if (square >= apart * apart) continue;
    const distance = isqrt(square);
    const half = (apart - distance + 1) >> 1;
    // On the same spot any direction will do.
    const angle = (i + j) * 37;
    const alongX = distance === 0 ? along(half, cos256(angle)) : idiv(dx * half, distance);
    const alongY = distance === 0 ? along(half, sin256(angle)) : idiv(dy * half, distance);
    pushX[i] = pushX[i]! + alongX;
    pushY[i] = pushY[i]! + alongY;
    pushX[j] = pushX[j]! - alongX;
    pushY[j] = pushY[j]! - alongY;
  }
}
