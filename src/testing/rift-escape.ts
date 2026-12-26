/**
 * How the bots of Rift Hunter leave the warnings of a boss. These are far larger than those of the
 * other foes, and several lie there at once. Whoever only asks "where am I when it hits if I walk on
 * and on" runs into the wall or out of one warning into the next, although three steps are enough.
 *
 * So in a boss room a bot also thinks of stopping: 16 ways, cut at walls, with a stop every half
 * tile, and standing still. It takes the fewest hits, then the shortest walk. A person does the same
 * with one look at the picture.
 */
import { touches } from '../app/game/rift/areas';
import { HERO_RADIUS } from '../app/game/rift/collide';
import { TILE } from '../app/game/rift/fixed';
import { AREA_CAP, type World } from '../app/game/rift/world';
import { STAND, WAYS, isOpen, isWarning, pace, placeAfter } from './rift-ways';

const STOP_EVERY = TILE / 2;
/** Walls are looked for in steps of this length. */
const FEEL = TILE / 4;

export interface Escape {
  /** One of the ways, or STAND. */
  readonly way: number;
  /** Units to walk; then it stops. */
  readonly length: number;
  readonly hits: number;
}

/** Places in the pool of the warnings a bot knows. */
export function knownWarnings(w: World, isKnown: (i: number) => boolean): readonly number[] {
  const known: number[] = [];
  for (let i = 0; i < AREA_CAP; i++) if (isWarning(w, i) && isKnown(i)) known.push(i);
  return known;
}

/** How far you can walk straight on, at most `most` units. */
function freeLength(w: World, way: number, most: number): number {
  if (way === STAND) return 0;
  let length = 0;
  while (length < most && isOpen(w, way, Math.min(most, length + FEEL))) length += FEEL;
  return Math.min(length, most);
}

/** How many of the known warnings hit whoever walks `way` for `length` units and then stands. */
function hitsStopping(w: World, known: readonly number[], way: number, length: number): number {
  const speed = pace(w);
  return known.filter((i) => {
    const [x, y] = placeAfter(w, way, Math.min(length, speed * w.area.windup[i]!));
    return touches(w, i, x, y, HERO_RADIUS);
  }).length;
}

/** As far as you get before the last of the known warnings hits. */
function reachOf(w: World, known: readonly number[]): number {
  return pace(w) * Math.max(0, ...known.map((i) => w.area.windup[i]!));
}

/** Whether you are hit if you walk `way` until the last one has hit, or until a wall. */
export function isHitOn(w: World, known: readonly number[], way: number): boolean {
  return hitsStopping(w, known, way, freeLength(w, way, reachOf(w, known))) > 0;
}

/** The best way out of the known warnings; null if the wished way is good enough. */
export function escapeFrom(w: World, known: readonly number[], wish: number): Escape | null {
  if (known.length === 0 || !isHitOn(w, known, wish)) return null;
  const most = reachOf(w, known);
  let best: Escape = { way: STAND, length: 0, hits: hitsStopping(w, known, STAND, 0) };
  for (let way = 0; way < WAYS; way++) {
    const free = freeLength(w, way, most);
    for (let stop = STOP_EVERY; free > 0; stop += STOP_EVERY) {
      const length = Math.min(stop, free);
      const hits = hitsStopping(w, known, way, length);
      if (hits < best.hits || (hits === best.hits && length < best.length)) {
        best = { way, length, hits };
      }
      if (length === free) break;
    }
  }
  return best;
}
