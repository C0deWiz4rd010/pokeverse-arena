/**
 * Everything on the floor that hurts: the blows and patches of your attacks, and the announced
 * attacks of the foes. An area is its picture and its hit test in one, so what you see is what is hit.
 *
 * - **Yours** hit from the tick they appear and stay for a moment. Whoever is in them or gets into
 *   them is hit once; a patch hits anew every `every` ticks. `source` = attack 0–3, `power` = share of
 *   its damage in thousandths.
 * - **Theirs** first wind up. In the tick the warning ends, whoever stands in it is hit, and only
 *   then: the picture stays a moment longer, but nobody is hurt by walking into something that is
 *   over. `source` = index of the foe, `power` = power of the attack; 0 only shows where it aims.
 *   `hit0` = the tick in which it started, because marks are only needed for foes.
 */
import { AREA_SHAPE, OWNER, RIFT_SHAPE } from './codes';
import { FOE_RADIUS, HERO_RADIUS } from './collide';
import { hitFoe, hitHero, payRecoil } from './effects';
import { headingOf, idiv } from './fixed';
import { angleBetween, clearLength, forward, sideways } from './geometry';
import { AREA_CAP, FOE_CAP, H, type World } from './layout';
import { strengthOf } from './status';

/** Ticks a blow can be seen, yours or theirs. */
export const BLOW_TICKS = 6;
/** No warning is ever shorter. */
export const WARNING_MIN = 30;

/** The lowest free area, all columns 0 except the shape; -1 if there is none. */
export function claimArea({ area }: World, shape: number): number {
  const i = area.shape.indexOf(0);
  if (i < 0) return -1;
  area.shape[i] = shape;
  area.owner[i] = area.source[i] = area.x[i] = area.y[i] = area.heading[i] = 0;
  area.a[i] = area.b[i] = area.windup[i] = area.windupMax[i] = area.active[i] = 0;
  area.every[i] = area.power[i] = area.type[i] = 0;
  area.hit0[i] = area.hit1[i] = area.hit2[i] = 0;
  return i;
}

/**
 * A foe announces an attack; -1 if the pool is full, then it must not attack. `type` is a type code.
 * `windup` is the warning in ticks before the options of the player count: so many inputs you have
 * after the first picture, because the tick in which it starts does not count. A lane ends at the
 * first wall, except for Ghost attacks. Sizes as in {@link AREA_SHAPE}.
 */
export function startFoeArea(
  w: World,
  foe: number,
  shape: number,
  x: number,
  y: number,
  heading: number,
  a: number,
  b: number,
  windup: number,
  power: number,
  type: number,
): number {
  const i = claimArea(w, shape);
  if (i < 0) return -1;
  const { area, h, room } = w;
  area.owner[i] = OWNER.foe;
  area.hit0[i] = h[H.tick]!;
  area.source[i] = foe;
  area.x[i] = x;
  area.y[i] = y;
  area.heading[i] = heading & 255;
  area.a[i] = shape === AREA_SHAPE.lane ? clearLength(room, x, y, heading, a, type) : a;
  area.b[i] = b;
  area.windup[i] = area.windupMax[i] = Math.max(WARNING_MIN, idiv(windup * room.warnPct, 100));
  area.active[i] = BLOW_TICKS;
  area.power[i] = power;
  area.type[i] = type;
  return i;
}

/** Part of a tick: warnings run down, blows hit. */
export function runAreas(w: World): void {
  const { area } = w;
  for (let i = 0; i < AREA_CAP; i++) {
    if (area.shape[i] === 0 || area.type[i] === 0) continue;
    if (area.owner[i] === OWNER.foe) runFoeArea(w, i);
    else runHeroArea(w, i);
  }
}

function runFoeArea(w: World, i: number): void {
  const { area, foe, h } = w;
  if (area.shape[i] === RIFT_SHAPE) return;
  if (area.windup[i]! > 0) {
    // Nobody has seen it yet.
    if (area.hit0[i] === h[H.tick]) return;
    area.windup[i] = area.windup[i]! - 1;
    if (area.windup[i] > 0 || area.power[i] === 0) return;
    if (!touches(w, i, h[H.x]!, h[H.y]!, HERO_RADIUS)) return;
    const from = area.source[i]!;
    hitHero(w, foe.species[from]!, area.type[i]!, area.power[i]!, strengthOf(w, from));
    return;
  }
  age(area, i);
}

function runHeroArea(w: World, i: number): void {
  const { area } = w;
  const every = area.every[i]!;
  if (every === 0 || area.active[i]! % every === 0) strikeFoes(w, i, every > 0);
  age(area, i);
}

function age(area: World['area'], i: number): void {
  area.active[i] = area.active[i]! - 1;
  if (area.active[i] <= 0) area.shape[i] = 0;
}

/** `again`: whoever was hit before is hit again. */
function strikeFoes(w: World, i: number, again: boolean): void {
  const { area, foe } = w;
  const slot = area.source[i]!;
  const fresh = isUnused(area, i);
  let hardest = 0;
  for (let f = 0; f < FOE_CAP; f++) {
    const kind = foe.kind[f]!;
    if (kind === 0 || (!again && wasHit(area, i, f))) continue;
    if (!touches(w, i, foe.x[f]!, foe.y[f]!, FOE_RADIUS[kind]!)) continue;
    const first = isUnused(area, i);
    markHit(area, i, f);
    hardest = Math.max(hardest, hitFoe(w, f, slot, area.power[i]!, first));
  }
  // Once per cast, so not for those who come late.
  if (fresh || again) payRecoil(w, slot, hardest);
}

/* --------------------------------------------------------------- hit marks */

/** The marks are one bit per foe in three numbers. */
function markOf(area: World['area'], f: number): Int32Array {
  return f < 32 ? area.hit0 : f < 64 ? area.hit1 : area.hit2;
}

function wasHit(area: World['area'], i: number, f: number): boolean {
  return ((markOf(area, f)[i]! >> (f & 31)) & 1) === 1;
}

function markHit(area: World['area'], i: number, f: number): void {
  const marks = markOf(area, f);
  marks[i] = marks[i]! | (1 << (f & 31));
}

function isUnused(area: World['area'], i: number): boolean {
  return (area.hit0[i]! | area.hit1[i]! | area.hit2[i]!) === 0;
}

/* ---------------------------------------------------------------- geometry */

/** Whether a circle touches area `i`: exactly what its picture covers, to about a unit. */
export function touches({ area }: World, i: number, x: number, y: number, r: number): boolean {
  const dx = x - area.x[i]!;
  const dy = y - area.y[i]!;
  const a = area.a[i]!;
  const b = area.b[i]!;
  const heading = area.heading[i]!;
  const square = dx * dx + dy * dy;
  switch (area.shape[i]) {
    case AREA_SHAPE.circle:
      return square < (a + r) * (a + r);
    case AREA_SHAPE.ring:
      return square < (a + r) * (a + r) && (r >= b || square > (b - r) * (b - r));
    case AREA_SHAPE.lane: {
      const ahead = forward(dx, dy, heading);
      const past = Math.max(0, 0 - ahead, ahead - a);
      const beside = Math.max(0, Math.abs(sideways(dx, dy, heading)) - b);
      return past * past + beside * beside < r * r;
    }
    case AREA_SHAPE.cone: {
      if (square >= (a + r) * (a + r)) return false;
      if (Math.abs(angleBetween(headingOf(dx, dy), heading)) <= b) return true;
      return nearEdge(dx, dy, heading - b, a, r) || nearEdge(dx, dy, heading + b, a, r);
    }
    default:
      return false;
  }
}

/** Whether a circle at (dx, dy) touches a line of length `a` from the origin. */
function nearEdge(dx: number, dy: number, heading: number, a: number, r: number): boolean {
  const ahead = forward(dx, dy, heading);
  const past = Math.max(0, 0 - ahead, ahead - a);
  const beside = sideways(dx, dy, heading);
  return past * past + beside * beside < r * r;
}
