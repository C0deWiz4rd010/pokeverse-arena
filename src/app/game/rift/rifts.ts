/**
 * Where foes come from: a rift opens on free ground away from you, everybody can see it for a
 * while, and then somebody steps out. Rifts live in the pool of areas, with a shape of their own.
 * They hurt nobody, and they run down here and not in `areas.ts`, because only here is it known
 * who comes: `hit0` = the tick in which it opened, `hit1` = kind, elite and points, `hit2` = species.
 */
import { WARNING_MIN, claimArea } from './areas';
import { ELITE, OWNER, RIFT_SHAPE } from './codes';
import { FOE_RADIUS } from './collide';
import { TILE, along, cos256, idiv, sin256 } from './fixed';
import { attackType, enterFoe, speciesOf } from './foes';
import { isWall } from './geometry';
import { AREA_CAP, FOE_CAP, H, KIND, type World } from './layout';

/** Ticks a rift of a wave can be seen before somebody steps out. */
export const RIFT_TICKS = 45;
/** No rift opens closer to you. */
export const RIFT_AWAY = 3 * TILE;

/** What a rift belongs to when no foe has called it. */
const NOBODY = -1;
const KIND_BITS = 4;
const ELITE_BITS = 4;

/** Opens a rift; -1 if the pool of areas is full. */
export function openRift(
  w: World,
  source: number,
  kind: number,
  species: number,
  x: number,
  y: number,
  ticks: number,
  elite: number,
  points: number,
): number {
  const i = claimArea(w, RIFT_SHAPE);
  if (i < 0) return -1;
  const { area, h } = w;
  area.owner[i] = OWNER.foe;
  area.source[i] = source;
  area.x[i] = x;
  area.y[i] = y;
  area.a[i] = FOE_RADIUS[kind]!;
  area.windup[i] = area.windupMax[i] = ticks;
  area.type[i] = attackType(species);
  area.hit0[i] = h[H.tick]!;
  area.hit1[i] = kind | (elite << KIND_BITS) | (points << (KIND_BITS + ELITE_BITS));
  area.hit2[i] = species;
  return i;
}

/** For a foe of a wave. */
export function openWaveRift(
  w: World,
  kind: number,
  species: number,
  x: number,
  y: number,
  elite: number,
  points: number,
): number {
  return openRift(w, NOBODY, kind, species, x, y, RIFT_TICKS, elite, points);
}

export function countRifts({ area }: World): number {
  let open = 0;
  for (let i = 0; i < AREA_CAP; i++) if (area.shape[i] === RIFT_SHAPE) open++;
  return open;
}

/** Whether a rift is open exactly here. */
export function isRiftAt({ area }: World, x: number, y: number): boolean {
  for (let i = 0; i < AREA_CAP; i++) {
    if (area.shape[i] === RIFT_SHAPE && area.x[i] === x && area.y[i] === y) return true;
  }
  return false;
}

export function isAwayFromYou({ h }: World, x: number, y: number): boolean {
  const dx = x - h[H.x]!;
  const dy = y - h[H.y]!;
  return dx * dx + dy * dy >= RIFT_AWAY * RIFT_AWAY;
}

/** Part of a tick: rifts run down, and whoever is due steps out. */
export function runRifts(w: World): void {
  const { area, h } = w;
  for (let i = 0; i < AREA_CAP; i++) {
    // As with warnings, the tick in which it opened does not count.
    if (area.shape[i] !== RIFT_SHAPE || area.hit0[i] === h[H.tick]) continue;
    if (area.windup[i]! > 0) area.windup[i] = area.windup[i]! - 1;
    if (area.windup[i] === 0) stepOut(w, i);
  }
}

/** With all places taken the rift stays open until there is one. */
function stepOut(w: World, i: number): void {
  const { area } = w;
  const packed = area.hit1[i]!;
  const kind = packed & ((1 << KIND_BITS) - 1);
  const elite = (packed >> KIND_BITS) & ((1 << ELITE_BITS) - 1);
  const points = packed >> (KIND_BITS + ELITE_BITS);
  const foe = enterFoe(w, kind, area.hit2[i]!, area.x[i]!, area.y[i]!, elite, points);
  if (foe >= 0) area.shape[i] = 0;
}

/* ------------------------------------------------------- called and split off */

/** So many swarmers come at a call, and out of an elite that falls apart. */
export const CALLED = 3;
/**
 * So often one caller calls. Without an end to it, whoever runs away from the swarmers instead of
 * going for the caller would never see the end of the room.
 */
export const CALLS_MAX = 4;
/** A caller opens its rifts so far away from itself. */
const CALL_AWAY = 1.25 * TILE;

/** How many more foes may come before the room is full. */
export function freePlaces(w: World): number {
  return w.h[H.aliveMax]! - w.h[H.alive]! - countRifts(w);
}

/** Whether a foe of this kind has room at a place. */
function isFree({ room }: World, kind: number, x: number, y: number): boolean {
  const r = FOE_RADIUS[kind]!;
  return (
    !isWall(room, x - r, y - r) &&
    !isWall(room, x + r, y - r) &&
    !isWall(room, x - r, y + r) &&
    !isWall(room, x + r, y + r)
  );
}

/** The swarmers of a zone take turns. */
function nextSwarmer(w: World, n: number): number {
  const list = speciesOf(w.room.zone, 'swarmer');
  return list[(w.h[H.nextId]! + n) % list.length]!;
}

/**
 * Foe `i` calls swarmers: rifts open around it and run down for as long as it warns. Breaking off
 * the call or defeating the caller closes them, like every warning. Returns the last area, or -1 if
 * nobody could come. The column `step` counts the calls.
 */
export function callFoes(w: World, i: number, warning: number): number {
  const { foe, room } = w;
  if (foe.step[i]! >= CALLS_MAX) return -1;
  const ticks = Math.max(WARNING_MIN, idiv(warning * room.warnPct, 100));
  let left = Math.min(CALLED, freePlaces(w));
  let last = -1;
  for (let n = 0; n < 8 && left > 0; n++) {
    // Opposite places first: 0, 3, 6, 1, 4, 7, 2, 5 eighths.
    const angle = foe.heading[i]! + ((n * 3) & 7) * 32;
    const x = foe.x[i]! + along(CALL_AWAY, cos256(angle));
    const y = foe.y[i]! + along(CALL_AWAY, sin256(angle));
    if (!isFree(w, KIND.swarmer, x, y) || !isAwayFromYou(w, x, y)) continue;
    const at = openRift(w, i, KIND.swarmer, nextSwarmer(w, n), x, y, ticks, 0, 0);
    if (at < 0) break;
    last = at;
    left--;
  }
  if (last >= 0) foe.step[i] = foe.step[i]! + 1;
  return last;
}

/**
 * Elites that fall apart. They do so at the end of the tick: whoever defeated them must not find
 * somebody new in the same place. Until then the row still tells where they fell.
 */
export function splitFallen(w: World): void {
  const { foe } = w;
  for (let i = 0; i < FOE_CAP; i++) {
    if (foe.kind[i] === 0 && foe.elite[i] === ELITE.split) split(w, i);
  }
}

function split(w: World, i: number): void {
  const { foe } = w;
  const x = foe.x[i]!;
  const y = foe.y[i]!;
  // The first of them may take this row.
  foe.elite[i] = 0;
  const count = Math.min(CALLED, freePlaces(w));
  // On the same spot: they push each other apart at once.
  for (let n = 0; n < count; n++) enterFoe(w, KIND.swarmer, nextSwarmer(w, 0), x, y, 0, 0);
}
