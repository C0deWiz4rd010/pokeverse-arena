/**
 * How your attacks get a place in the pool of areas. Apart from `areas.ts`, which lets them hit,
 * because what a hit does can put another area into the room.
 */
import { SLOTS } from './boon-moves';
import { OWNER, typeCode } from './codes';
import { SHAPE_SHARE } from './damage';
import { idiv } from './fixed';
import { GIFT } from './gifts';
import { AREA_CAP, type World } from './layout';

/** Ticks a blow can be seen, yours or theirs. */
export const BLOW_TICKS = 6;

/* A patch, of your attacks and of the boons. */
export const PATCH_RADIUS = 1229;
/** Five hits. A sixth would put Grass and Poison far above the other types, see `types-in-play.spec.ts`. */
export const PATCH_TICKS = 150;
export const PATCH_EVERY = 30;

/**
 * Attacks of boons only take a place while so many are free. The last ones are for your own attacks
 * and for the warnings of the foes: a gift must never cost you an attack.
 */
export const BOONS_LEAVE_FREE = 6;
/** Their power is that of one hit already, so there is no share of the shape. */
const WHOLE_SHARE = 1000;

/** The lowest free area, all columns 0 except the shape; -1 if there is none. */
export function claimArea({ area }: World, shape: number): number {
  const i = area.shape.indexOf(0);
  if (i >= 0) wipe(area, i, shape);
  return i;
}

function wipe(area: World['area'], i: number, shape: number): void {
  area.shape[i] = shape;
  area.owner[i] = area.source[i] = area.x[i] = area.y[i] = area.heading[i] = 0;
  area.a[i] = area.b[i] = area.windup[i] = area.windupMax[i] = area.active[i] = 0;
  area.every[i] = area.power[i] = area.type[i] = 0;
  area.hit0[i] = area.hit1[i] = area.hit2[i] = 0;
}

function hasRoomForBoons({ area }: World): boolean {
  let free = 0;
  for (let i = 0; i < AREA_CAP; i++) if (area.shape[i] === 0) free++;
  return free >= BOONS_LEAVE_FREE;
}

/** The place for an attack of a boon, or -1. */
function claimForBoon(w: World, source: number, shape: number, stays: boolean): number {
  const { area } = w;
  // Only one patch and one trail at a time: the new one takes the place of the last. Otherwise
  // whoever rolls all the time would lay the whole room out with them.
  if (stays) {
    for (let i = 0; i < AREA_CAP; i++) {
      if (area.shape[i] === 0 || area.owner[i] !== OWNER.hero || area.source[i] !== source)
        continue;
      wipe(area, i, shape);
      return i;
    }
  }
  return hasRoomForBoons(w) ? claimArea(w, shape) : -1;
}

/** Puts an area of attack `source` into the room, yours or that of a boon; left out without a place. */
export function placeAttack(
  w: World,
  source: number,
  shape: number,
  x: number,
  y: number,
  heading: number,
  a: number,
  b: number,
  active: number,
  every: number,
): void {
  const i = source < SLOTS ? claimArea(w, shape) : claimForBoon(w, source, shape, every > 0);
  if (i < 0) return;
  const { area } = w;
  const move = w.attacks[source]!;
  area.owner[i] = OWNER.hero;
  area.source[i] = source;
  area.x[i] = x;
  area.y[i] = y;
  area.heading[i] = heading & 255;
  area.a[i] = a;
  area.b[i] = b;
  area.active[i] = active;
  area.every[i] = every;
  area.power[i] = source < SLOTS ? SHAPE_SHARE[move.shape] : WHOLE_SHARE;
  area.type[i] = typeCode(move.type);
}

/** Size of attack `source` in percent: items make everything larger, a Water boon attacks 2–4. */
export function areaPctOf({ hero, gift }: World, source: number): number {
  const others = source > 0 && source < SLOTS ? gift[GIFT['water-others']]! : 0;
  return hero.mods.areaPct + others;
}

/** A length of attack `source` with everything that makes it larger. */
export function scaled(w: World, source: number, length: number): number {
  return idiv(length * areaPctOf(w, source), 100);
}
