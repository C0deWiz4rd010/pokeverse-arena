/**
 * Where a foe goes: closer, away or aside, around whatever is in the way and not into its friends.
 * There is no path search. A foe that cannot go straight picks a side and follows the wall on that
 * side until the straight way is free again. That is enough because no room has a pocket
 * (`rooms.spec.ts`), and it is why the side is kept: choosing anew each time, it would sway in
 * front of a pillar for ever.
 *
 * The column `side` holds it: 0 = no wall in the way, otherwise the sign is the side, and what goes
 * beyond 1 counts the thoughts until the foe may turn round again.
 */
import { FOE_STATE } from './codes';
import { FOE_RADIUS } from './collide';
import { TILE, along, cos256, headingOf, idiv, sin256 } from './fixed';
import { isWall } from './geometry';
import { nearFoes } from './grid';
import { FOE_CAP, H, type World } from './layout';
import type { RoomSpec } from './types';

/** How far ahead a foe looks for walls. */
const LOOK = 1.25 * TILE;
const LOOK_STEP = TILE / 4;
/** Whoever leans on a wall can still walk along it. */
const SKIN = 48;
/** It tries directions this far apart, up to straight back. */
const TURN_STEP = 16;
const TURN_MOST = 128;
/** Friends closer than this, from middle to middle, push it aside. A shift, so that it is cheap. */
const CROWD = 1.25 * TILE;
const CROWD_PART = (CROWD * CROWD) >> 10;
/** How much the wish to get on weighs against the crowd. */
const WISH = TILE / 2;
/** Whoever is where it wants to be ignores a crowd weaker than this. */
const CALM = 200;
/**
 * Whoever has turned round at a wall stays with it for so many thoughts, one second. Without that,
 * a group in a corner turns round at every thought and gets nowhere.
 */
const TURN_PAUSE = 15;
/** Half the width a foe needs to see you: that of a shot, so that no corner catches it. */
const SIGHT = TILE / 8;

/** Whether somebody of radius `r` can go `length` units straight on. */
export function isClear(
  room: RoomSpec,
  x: number,
  y: number,
  heading: number,
  length: number,
  r: number,
): boolean {
  const cos = cos256(heading);
  const sin = sin256(heading);
  const slim = r - SKIN;
  const sideX = along(slim, 0 - sin);
  const sideY = along(slim, cos);
  const frontX = along(slim, cos);
  const frontY = along(slim, sin);
  for (let way = LOOK_STEP; way < length + LOOK_STEP; way += LOOK_STEP) {
    const far = Math.min(way, length);
    const px = x + along(far, cos);
    const py = y + along(far, sin);
    if (
      isWall(room, px + sideX, py + sideY) ||
      isWall(room, px - sideX, py - sideY) ||
      isWall(room, px + frontX, py + frontY)
    ) {
      return false;
    }
  }
  return true;
}

/** Whether no wall lies between two places; `r` = half the width of what must fit through. */
export function sees(
  room: RoomSpec,
  x: number,
  y: number,
  toX: number,
  toY: number,
  r: number,
): boolean {
  const dx = toX - x;
  const dy = toY - y;
  const steps = idiv(Math.max(Math.abs(dx), Math.abs(dy)), LOOK_STEP) + 1;
  const heading = headingOf(dx, dy);
  const sideX = along(r, 0 - sin256(heading));
  const sideY = along(r, cos256(heading));
  for (let n = 1; n < steps; n++) {
    const px = x + idiv(dx * n, steps);
    const py = y + idiv(dy * n, steps);
    if (isWall(room, px + sideX, py + sideY) || isWall(room, px - sideX, py - sideY)) return false;
  }
  return true;
}

/**
 * Whether foe `i` sees you. Walking and attacking must ask the same question: a foe that has
 * arrived by a narrower line than its attack needs would stand there and never attack.
 */
export function seesYou({ h, foe, room }: World, i: number): boolean {
  return sees(room, foe.x[i]!, foe.y[i]!, h[H.x]!, h[H.y]!, SIGHT);
}

/* ------------------------------------------------------------------ crowd */

/** Scratch, filled anew for every foe. */
const near = new Int32Array(FOE_CAP);
/** Results of {@link feelCrowd}. */
let crowdX = 0;
let crowdY = 0;
/** Somebody with a lower index goes around the same wall the other way. */
let isMet = false;

/** Adds up how the friends around foe `i` push it. The grid must be filled. */
function feelCrowd({ foe }: World, i: number, x: number, y: number): void {
  crowdX = crowdY = 0;
  isMet = false;
  const other = 0 - foe.side[i]!;
  const count = nearFoes(x, y, CROWD, near);
  for (let n = 0; n < count; n++) {
    const j = near[n]!;
    if (j === i) continue;
    const dx = x - foe.x[j]!;
    const dy = y - foe.y[j]!;
    const left = CROWD_PART - ((dx * dx + dy * dy) >> 10);
    if (left <= 0) continue;
    if (j < i && foe.side[j]! * other > 0) isMet = true;
    crowdX += idiv(dx * left, CROWD_PART);
    crowdY += idiv(dy * left, CROWD_PART);
  }
  // As strong as three wishes at most, or a dense crowd would go anywhere but to you.
  crowdX = Math.max(-3 * WISH, Math.min(3 * WISH, crowdX));
  crowdY = Math.max(-3 * WISH, Math.min(3 * WISH, crowdY));
}

/* ------------------------------------------------------------------- walls */

/** The least turn to `side` (-1 or 1) at which the way is free; more than TURN_MOST = none. */
function freeTurn(
  room: RoomSpec,
  x: number,
  y: number,
  r: number,
  wish: number,
  side: number,
): number {
  let turn = TURN_STEP;
  while (turn <= TURN_MOST && !isClear(room, x, y, wish + side * turn, LOOK, r)) turn += TURN_STEP;
  return turn;
}

/** The way around what blocks `wish`. Remembers the side in the column `side`. */
function around(w: World, i: number, x: number, y: number, r: number, wish: number): number {
  const { foe, room } = w;
  const before = foe.side[i]!;
  // Two who meet at a wall would push against each other for ever, so one of them turns round.
  if (Math.abs(before) > 1) foe.side[i] = before - Math.sign(before);
  else if (isMet) foe.side[i] = (0 - before) * (1 + TURN_PAUSE);
  let side = Math.sign(foe.side[i]!);
  if (side === 0) {
    const right = freeTurn(room, x, y, r, wish, 1);
    const left = freeTurn(room, x, y, r, wish, -1);
    // Straight in front of a pillar half of them go left and half right.
    side = right === left ? ((foe.id[i]! & 1) << 1) - 1 : right < left ? 1 : -1;
    foe.side[i] = side;
  }
  const turn = freeTurn(room, x, y, r, wish, side);
  if (turn <= TURN_MOST) return wish + side * turn;
  foe.side[i] = 0 - side;
  return wish;
}

/* ------------------------------------------------------------------- goals */

/**
 * Decides where foe `i` walks until it thinks again. (dx, dy) leads to you; it wants to be between
 * `near` and `far` units away and to see you.
 */
export function steer(
  w: World,
  i: number,
  dx: number,
  dy: number,
  nearest: number,
  far: number,
): void {
  const { foe } = w;
  const x = foe.x[i]!;
  const y = foe.y[i]!;
  const square = dx * dx + dy * dy;
  feelCrowd(w, i, x, y);
  if (square > far * far || !seesYou(w, i)) {
    return approach(w, i, x, y, headingOf(dx, dy), square);
  }
  foe.side[i] = 0;
  if (square < nearest * nearest) return retreat(w, i, x, y, headingOf(0 - dx, 0 - dy));
  hold(w, i, x, y, headingOf(dx, dy));
}

function go({ foe }: World, i: number, heading: number): void {
  foe.heading[i] = heading & 255;
  foe.state[i] = FOE_STATE.walking;
}

function approach(w: World, i: number, x: number, y: number, wish: number, square: number): void {
  const { foe, room } = w;
  const r = FOE_RADIUS[foe.kind[i]!]!;
  // Nothing behind you matters.
  const look = square < LOOK * LOOK ? TILE / 2 : LOOK;
  if (!isClear(room, x, y, wish, look, r)) return go(w, i, around(w, i, x, y, r, wish));
  foe.side[i] = 0;
  const mixed = headingOf(along(WISH, cos256(wish)) + crowdX, along(WISH, sin256(wish)) + crowdY);
  go(w, i, isClear(room, x, y, mixed, TILE / 2, r) ? mixed : wish);
}

/** Away from you, along a wall if there is one; in a corner it stays and looks at you. */
function retreat(w: World, i: number, x: number, y: number, wish: number): void {
  const { foe, room } = w;
  const r = FOE_RADIUS[foe.kind[i]!]!;
  for (let turn = 0; turn <= TURN_MOST / 2; turn += TURN_STEP) {
    if (isClear(room, x, y, wish + turn, TILE / 2, r)) return go(w, i, wish + turn);
    if (isClear(room, x, y, wish - turn, TILE / 2, r)) return go(w, i, wish - turn);
  }
  stand(w, i, wish + TURN_MOST);
}

/** Where it wants to be: only a crowd moves it. */
function hold(w: World, i: number, x: number, y: number, toYou: number): void {
  const r = FOE_RADIUS[w.foe.kind[i]!]!;
  const aside = headingOf(crowdX, crowdY);
  const crowded = crowdX * crowdX + crowdY * crowdY > CALM * CALM;
  if (crowded && isClear(w.room, x, y, aside, TILE / 4, r)) return go(w, i, aside);
  stand(w, i, toYou);
}

function stand({ foe }: World, i: number, heading: number): void {
  foe.heading[i] = heading & 255;
  foe.state[i] = FOE_STATE.standing;
}
