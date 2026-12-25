/**
 * Everything that flies. A shot moves less per tick than the smallest target is wide, so it is
 * enough to look where it is after each step.
 */
import { areaPctOf } from './area-pool';
import { startFoeArea } from './areas';
import { AREA_SHAPE, OWNER, SHOT_KIND, typeCode } from './codes';
import { FOE_RADIUS, HERO_RADIUS } from './collide';
import { hitFoe, hitHero, payRecoil } from './effects';
import { TILE, along, cos256, headingOf, idiv, sin256 } from './fixed';
import { GHOST, angleBetween, isWall } from './geometry';
import { fillGrid, nearFoes } from './grid';
import { FOE_CAP, H, SHOT_CAP, type World } from './layout';
import { strengthOf } from './status';

export const SHOT_SPEED = 171;
export const SHOT_RADIUS = 160;
/** How far your shots fly. */
export const SHOT_RANGE = 6 * TILE;
/** Those of the foes cross more than half a room, so that you see them come. */
const FOE_SHOT_RANGE = 12 * TILE;
/** How far a homing shot turns per tick, in 1/256 turn. */
const HOMING_TURN = 8;

/** The lowest free place, all columns 0 except the kind; -1 if there is none. */
function claimShot({ shot }: World, kind: number): number {
  const i = shot.kind.indexOf(0);
  if (i < 0) return -1;
  shot.kind[i] = kind;
  shot.owner[i] = shot.slot[i] = shot.x[i] = shot.y[i] = shot.px[i] = shot.py[i] = 0;
  shot.vx[i] = shot.vy[i] = shot.r[i] = shot.life[i] = shot.pierce[i] = shot.homing[i] = 0;
  shot.power[i] = shot.type[i] = shot.lastHit[i] = 0;
  return i;
}

export function freeShots({ shot }: World, enough: number): boolean {
  let free = 0;
  for (let i = 0; i < SHOT_CAP && free < enough; i++) if (shot.kind[i] === 0) free++;
  return free >= enough;
}

/** Sends a shot off from (x, y). `speed` is at most {@link SHOT_SPEED}, or it could jump over a target. */
function launch(
  w: World,
  kind: number,
  x: number,
  y: number,
  heading: number,
  speed: number,
  r: number,
  range: number,
): number {
  const i = claimShot(w, kind);
  if (i < 0) return -1;
  const { shot } = w;
  shot.x[i] = shot.px[i] = x;
  shot.y[i] = shot.py[i] = y;
  shot.vx[i] = along(speed, cos256(heading));
  shot.vy[i] = along(speed, sin256(heading));
  shot.r[i] = r;
  shot.life[i] = idiv(range + speed - 1, speed);
  return i;
}

/** One of your shots from where you stand. `target` is the index of a foe to follow, or -1. */
export function fireShot(
  w: World,
  slot: number,
  kind: number,
  heading: number,
  share: number,
  target: number,
  pierce: number,
): void {
  const { h, shot, hero } = w;
  const r = idiv(SHOT_RADIUS * areaPctOf(w, slot), 100);
  const i = launch(w, kind, h[H.x]!, h[H.y]!, heading, SHOT_SPEED, r, SHOT_RANGE);
  if (i < 0) return;
  shot.owner[i] = OWNER.hero;
  shot.slot[i] = slot;
  shot.power[i] = share;
  shot.type[i] = typeCode(hero.moves[slot]!.type);
  shot.homing[i] = target + 1;
  shot.pierce[i] = pierce;
}

/**
 * A foe shoots; -1 if the pool is full, then it must not attack. The power it has now goes with
 * the shot, because nobody knows who sits in its place in the pool when the shot arrives. So for
 * shots of foes `slot` = species.
 */
export function fireFoeShot(
  w: World,
  foe: number,
  heading: number,
  speed: number,
  power: number,
  type: number,
): number {
  const x = w.foe.x[foe]!;
  const y = w.foe.y[foe]!;
  const i = launch(w, SHOT_KIND.lead, x, y, heading, speed, SHOT_RADIUS, FOE_SHOT_RANGE);
  if (i < 0) return -1;
  const { shot } = w;
  shot.owner[i] = OWNER.foe;
  shot.slot[i] = w.foe.species[foe]!;
  shot.power[i] = idiv(power * strengthOf(w, foe), 100);
  shot.type[i] = type;
  return i;
}

/**
 * The line along which a foe is about to shoot: a warning that hurts nobody itself. It counts like
 * all warnings, so the shot may leave `windup` ticks after the one in which the line started.
 */
export function aimFoeShot(
  w: World,
  foe: number,
  heading: number,
  windup: number,
  type: number,
): number {
  const x = w.foe.x[foe]!;
  const y = w.foe.y[foe]!;
  const b = SHOT_RADIUS;
  return startFoeArea(w, foe, AREA_SHAPE.lane, x, y, heading, SHOT_RANGE, b, windup, 0, type);
}

/* ------------------------------------------------------------------- ticks */

/** Scratch, filled anew for every shot. */
const near = new Int32Array(FOE_CAP);
/** No foe is wider. */
const WIDEST = Math.max(...FOE_RADIUS);

/** Part of a tick: all shots fly on and hit. */
export function runShots(w: World): void {
  const { shot } = w;
  let gridReady = false;
  for (let i = 0; i < SHOT_CAP; i++) {
    if (shot.kind[i] === 0 || shot.type[i] === 0) continue;
    const mine = shot.owner[i] === OWNER.hero;
    if (mine && shot.homing[i] !== 0) steer(w, i);
    shot.x[i] = shot.x[i]! + shot.vx[i]!;
    shot.y[i] = shot.y[i]! + shot.vy[i]!;
    shot.life[i] = shot.life[i]! - 1;
    if (isStoppedByWall(w, i)) {
      shot.kind[i] = 0;
      continue;
    }
    if (mine && !gridReady) {
      // The foes moved since the grid was last filled. They do not move again while shots fly.
      fillGrid(w.room, w.foe);
      gridReady = true;
    }
    const gone = mine ? hitsFoe(w, i) : hitsHero(w, i);
    if (gone || shot.life[i] === 0) shot.kind[i] = 0;
  }
}

/** Ghost shots fly through walls, but not out of the room. */
function isStoppedByWall({ shot, room }: World, i: number): boolean {
  const x = shot.x[i]!;
  const y = shot.y[i]!;
  if (shot.type[i] !== GHOST) return isWall(room, x, y);
  return x < 0 || y < 0 || x >= room.w * TILE || y >= room.h * TILE;
}

/** Turns towards its foe; when that one is gone it flies straight on, see also `health.ts`. */
function steer({ shot, foe }: World, i: number): void {
  const target = shot.homing[i]! - 1;
  if (foe.kind[target] === 0) {
    shot.homing[i] = 0;
    return;
  }
  const now = headingOf(shot.vx[i]!, shot.vy[i]!);
  const to = headingOf(foe.x[target]! - shot.x[i]!, foe.y[target]! - shot.y[i]!);
  const turn = Math.max(-HOMING_TURN, Math.min(HOMING_TURN, angleBetween(to, now)));
  if (turn === 0) return;
  shot.vx[i] = along(SHOT_SPEED, cos256(now + turn));
  shot.vy[i] = along(SHOT_SPEED, sin256(now + turn));
}

/** One foe per tick, the lowest index first. Returns whether the shot is used up. */
function hitsFoe(w: World, i: number): boolean {
  const { shot, foe } = w;
  const x = shot.x[i]!;
  const y = shot.y[i]!;
  const r = shot.r[i]!;
  const count = nearFoes(x, y, r + WIDEST, near);
  let hit = FOE_CAP;
  for (let n = 0; n < count; n++) {
    const f = near[n]!;
    // Somebody may have fallen since the grid was filled.
    if (f >= hit || foe.kind[f] === 0 || foe.id[f] === shot.lastHit[i]) continue;
    const dx = foe.x[f]! - x;
    const dy = foe.y[f]! - y;
    const reach = r + FOE_RADIUS[foe.kind[f]!]!;
    if (dx * dx + dy * dy < reach * reach) hit = f;
  }
  if (hit === FOE_CAP) return false;
  const slot = shot.slot[i]!;
  const id = foe.id[hit]!;
  const first = shot.kind[i] === SHOT_KIND.lead && shot.lastHit[i] === 0;
  payRecoil(w, slot, hitFoe(w, hit, slot, shot.power[i]!, first));
  if (shot.pierce[i] === 0) return true;
  // It remembers one foe, so it may only pass one: a second would forget the first.
  shot.pierce[i] = 0;
  shot.lastHit[i] = id;
  shot.homing[i] = 0;
  return false;
}

/** What you avoid flies on. */
function hitsHero(w: World, i: number): boolean {
  const { h, shot } = w;
  const dx = h[H.x]! - shot.x[i]!;
  const dy = h[H.y]! - shot.y[i]!;
  const reach = shot.r[i]! + HERO_RADIUS;
  if (dx * dx + dy * dy >= reach * reach) return false;
  return hitHero(w, shot.slot[i]!, shot.type[i]!, shot.power[i]!, 100);
}
