/**
 * Your four attacks: when one starts, where it goes and what it puts into the room. You never aim:
 * the nearest foe in range is the target, and the way you walk says which one you mean.
 */
import { BLOW_TICKS, claimArea } from './areas';
import { AREA_SHAPE, OWNER, SHOT_KIND, typeCode } from './codes';
import { FOE_RADIUS, HERO_RADIUS } from './collide';
import { SHAPE_SHARE } from './damage';
import { castEffect } from './effects';
import { EV, YOU, emit } from './events';
import { TILE, along, cos256, headingOf, idiv, isqrt, sin256 } from './fixed';
import { LENGTH_STEP, angleBetween, clearLength, forward, sideways } from './geometry';
import { DASH_SPEED } from './hero';
import { clearPress, isHeld, isMoving, isWaiting } from './input';
import { FOE_CAP, H, type World } from './layout';
import { SHOT_RANGE, fireShot, freeShots } from './shots';
import type { MoveShape, RiftMove } from './types';

export const SLOTS = 4;

/* Sizes; angles in 1/256 turn. */
const CONE_RADIUS = 2.5 * TILE;
const CONE_HALF = 32;
const LANE_LENGTH = 6 * TILE;
/** Half of 0.8 tiles, rounded. */
const LANE_HALF = 410;
const BLAST_RADIUS = 1.5 * TILE;
const RING_RADIUS = 3 * TILE;
const RING_HOLE = RING_RADIUS / 2;
const PATCH_RADIUS = 1229;
/** Five hits. A sixth would put Grass and Poison far above the other types, see `types-in-play.spec.ts`. */
const PATCH_TICKS = 150;
const PATCH_EVERY = 30;
const DASH_LENGTH = 2.5 * TILE;
/** Between the shots of a fan. */
const FAN_TURN = 10;
const FAN_SHOTS = 3;

/** How far away the target may be, measured to its rim; see {@link rangeOf}. */
const RANGE: Readonly<Record<MoveShape, number>> = {
  shot: SHOT_RANGE,
  fan: SHOT_RANGE,
  cone: CONE_RADIUS,
  lane: LANE_LENGTH,
  blast: SHOT_RANGE,
  ring: RING_RADIUS,
  dash: DASH_LENGTH,
  patch: SHOT_RANGE,
};
/** Within this of the way you walk a foe counts as half as far. */
const AHEAD = 32;
/** Where a thrown attack lands when there is nobody to throw it at. */
const THROW = 2.5 * TILE;

/* ------------------------------------------------------------------- timing */

/**
 * The attack part of your tick. A press starts a wind-up in which you can still walk; when it is
 * over the attack goes off and only then costs its cooldown. So a dodge breaks it off for free.
 */
export function runAttacks(w: World, input: number): void {
  const { h } = w;
  if (h[H.castSlot] === 0) begin(w, input);
  if (h[H.castSlot] === 0 || h[H.castT]! > 0) return;
  const slot = h[H.castSlot]! - 1;
  h[H.castSlot] = 0;
  const move = w.hero.moves[slot]!;
  // Foes may have taken the last place in the meantime.
  if (!hasPlace(w, move.shape)) return;
  h[H.cd0 + slot] = idiv(move.cooldown * w.hero.mods.cooldownPct, 100);
  release(w, slot, move, input);
}

/** A press comes before a button that is only held, then the lower number. */
function begin(w: World, input: number): void {
  const { h } = w;
  if (h[H.dodgeT]! > 0 || h[H.dashT]! > 0) return;
  for (let slot = 0; slot < SLOTS; slot++) if (isWaiting(h, slot + 1) && tryStart(w, slot)) return;
  for (let slot = 0; slot < SLOTS; slot++) if (isHeld(input, slot + 1) && tryStart(w, slot)) return;
}

function tryStart(w: World, slot: number): boolean {
  const { h, hero } = w;
  const move = hero.moves[slot];
  if (!move || h[H.cd0 + slot]! > 0 || !hasPlace(w, move.shape)) return false;
  clearPress(h, slot + 1);
  h[H.castSlot] = slot + 1;
  h[H.castT] = move.windup;
  return true;
}

/** Without a free place in the pool an attack does not start and costs nothing. */
function hasPlace(w: World, shape: MoveShape): boolean {
  if (shape === 'fan') return freeShots(w, FAN_SHOTS);
  if (shape === 'shot') return freeShots(w, 1);
  return w.area.shape.includes(0);
}

/* --------------------------------------------------------------------- aim */

/**
 * The nearest foe whose rim is within `range`; -1 if there is none. While you walk, foes within an
 * eighth of a turn of your way count as half as far. The lower index wins a tie.
 */
export function aimAt(w: World, range: number, walking: boolean): number {
  const { h, foe } = w;
  let best = -1;
  let least = 0;
  for (let i = 0; i < FOE_CAP; i++) {
    const kind = foe.kind[i]!;
    if (kind === 0) continue;
    const dx = foe.x[i]! - h[H.x]!;
    const dy = foe.y[i]! - h[H.y]!;
    const reach = range + FOE_RADIUS[kind]!;
    const square = dx * dx + dy * dy;
    if (square > reach * reach) continue;
    // Half the distance is a quarter of the square; the others take four times theirs instead.
    const off = Math.abs(angleBetween(headingOf(dx, dy), h[H.heading]!));
    const weight = walking && off <= AHEAD ? square : 4 * square;
    if (best >= 0 && weight >= least) continue;
    best = i;
    least = weight;
  }
  return best;
}

/** Cones and rings start where you stand, so a bonus on their size carries them further. */
function rangeOf(w: World, shape: MoveShape): number {
  return shape === 'cone' || shape === 'ring' ? scaled(w, RANGE[shape]) : RANGE[shape];
}

/* ----------------------------------------------------------------- release */

function release(w: World, slot: number, move: RiftMove, input: number): void {
  const { h, foe } = w;
  const walking = isMoving(input);
  const target = aimAt(w, rangeOf(w, move.shape), walking);
  let heading = h[H.heading]!;
  if (target >= 0) {
    heading = headingOf(foe.x[target]! - h[H.x]!, foe.y[target]! - h[H.y]!);
    // Whoever stands still turns to the target.
    if (!walking) h[H.heading] = heading;
  }
  emit(w, EV.cast, YOU, slot);
  castEffect(w, move);
  switch (move.shape) {
    case 'shot':
      return shoot(w, slot, SHOT_KIND.lead, heading, target);
    case 'fan':
      shoot(w, slot, SHOT_KIND.lead, heading, target);
      shoot(w, slot, SHOT_KIND.side, heading - FAN_TURN, target);
      return shoot(w, slot, SHOT_KIND.side, heading + FAN_TURN, target);
    case 'cone':
      return blow(w, slot, AREA_SHAPE.cone, heading, scaled(w, CONE_RADIUS), CONE_HALF);
    case 'ring':
      return blow(w, slot, AREA_SHAPE.ring, heading, scaled(w, RING_RADIUS), RING_HOLE);
    case 'lane': {
      const length = reachOf(w, heading, LANE_LENGTH, move);
      return blow(w, slot, AREA_SHAPE.lane, heading, length, scaled(w, LANE_HALF));
    }
    case 'dash':
      return dash(w, slot, heading, move);
    case 'blast':
      return drop(w, slot, target, heading, scaled(w, BLAST_RADIUS), BLOW_TICKS, 0, move);
    case 'patch': {
      const r = scaled(w, PATCH_RADIUS);
      return drop(w, slot, target, heading, r, PATCH_TICKS, PATCH_EVERY, move);
    }
  }
}

function scaled(w: World, length: number): number {
  return idiv(length * w.hero.mods.areaPct, 100);
}

/** How far you can strike in a direction before a wall is in the way. */
function reachOf({ h, room }: World, heading: number, length: number, move: RiftMove): number {
  return clearLength(room, h[H.x]!, h[H.y]!, heading, length, typeCode(move.type));
}

/** Psychic and Bug shots follow their target like moves that never miss; Bug and Flying pass one foe. */
function shoot(w: World, slot: number, kind: number, heading: number, target: number): void {
  const { type, homing, shape } = w.hero.moves[slot]!;
  const follows = homing || type === 'psychic' || type === 'bug';
  const pierce = type === 'bug' || type === 'flying' ? 1 : 0;
  fireShot(w, slot, kind, heading, SHAPE_SHARE[shape], follows ? target : -1, pierce);
}

/** An area that starts where you stand. */
function blow(w: World, slot: number, shape: number, heading: number, a: number, b: number): void {
  place(w, slot, shape, w.h[H.x]!, w.h[H.y]!, heading, a, b, BLOW_TICKS, 0);
}

/** A circle on the target, or a little ahead of you. */
function drop(
  w: World,
  slot: number,
  target: number,
  heading: number,
  r: number,
  active: number,
  every: number,
  move: RiftMove,
): void {
  const { h, foe } = w;
  const far = target < 0 ? reachOf(w, heading, THROW, move) : 0;
  const x = target < 0 ? h[H.x]! + along(far, cos256(heading)) : foe.x[target]!;
  const y = target < 0 ? h[H.y]! + along(far, sin256(heading)) : foe.y[target]!;
  place(w, slot, AREA_SHAPE.circle, x, y, heading, r, 0, active, every);
}

function place(
  w: World,
  slot: number,
  shape: number,
  x: number,
  y: number,
  heading: number,
  a: number,
  b: number,
  active: number,
  every: number,
): void {
  const { area, hero } = w;
  const i = claimArea(w, shape);
  if (i < 0) return;
  const move = hero.moves[slot]!;
  area.owner[i] = OWNER.hero;
  area.source[i] = slot;
  area.x[i] = x;
  area.y[i] = y;
  area.heading[i] = heading & 255;
  area.a[i] = a;
  area.b[i] = b;
  area.active[i] = active;
  area.every[i] = every;
  area.power[i] = SHAPE_SHARE[move.shape];
  area.type[i] = typeCode(move.type);
}

/* -------------------------------------------------------------------- dash */

/**
 * You rush ahead along a lane and hit everybody on it at once. Only Flying passes through: all
 * others stop in front of the first foe.
 */
function dash(w: World, slot: number, heading: number, move: RiftMove): void {
  const { h } = w;
  const free = reachOf(w, heading, DASH_LENGTH, move);
  const way = move.type === 'flying' ? free : freeWay(w, heading, free);
  // The next full step after your front, so that the lane surely reaches the foe that stops you.
  const length = Math.min(free, (idiv(way + HERO_RADIUS, LENGTH_STEP) + 1) * LENGTH_STEP);
  blow(w, slot, AREA_SHAPE.lane, heading, length, scaled(w, LANE_HALF));
  h[H.moveH] = heading & 255;
  h[H.dashT] = idiv(way, DASH_SPEED);
}

/**
 * How far your body gets before it runs into a foe that a lane of `length` reaches, at most
 * `length`. The lane is wider than you: whoever is only in the lane is hit, but stops nobody.
 */
function freeWay({ h, foe }: World, heading: number, length: number): number {
  let least = length;
  for (let i = 0; i < FOE_CAP; i++) {
    if (foe.kind[i] === 0) continue;
    const dx = foe.x[i]! - h[H.x]!;
    const dy = foe.y[i]! - h[H.y]!;
    const touch = HERO_RADIUS + FOE_RADIUS[foe.kind[i]!]!;
    const beside = sideways(dx, dy, heading);
    const ahead = forward(dx, dy, heading);
    if (ahead <= 0 || Math.abs(beside) >= touch) continue;
    const way = ahead - isqrt(touch * touch - beside * beside);
    // Foes crowd around you. Who touches you within the first step only counts when in front.
    if (way < DASH_SPEED && Math.abs(angleBetween(headingOf(dx, dy), heading)) > AHEAD) continue;
    if (way + HERO_RADIUS < length) least = Math.min(least, Math.max(0, way));
  }
  return least;
}
