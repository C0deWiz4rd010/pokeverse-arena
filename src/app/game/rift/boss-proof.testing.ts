/**
 * The proof that every attack of a boss can be walked out of: by the slowest Pokémon, without a
 * dodge, against the real walls, from every place in the room and wherever the boss stands. Used by
 * `boss-proof.spec.ts` with a coarse grid and by `tools/rift-sim.mjs --proof` with a fine one, so
 * nothing in here needs the test runner or Node.
 *
 * Ticks are counted from the picture on: after `n` of them you have given `n` inputs, and what warns
 * for `n` ticks hits at the end of the last.
 */
import { touches } from './areas';
import { bossFits } from './boss-landing';
import { PATTERNS, isLeap, layPattern, type BossPattern } from './boss-patterns';
import { HERO_RADIUS, moveCircle } from './collide';
import { BOSSES, type BossDef, type BossStep } from './data/kits';
import { TILE, along, cos256, sin256 } from './fixed';
import { walkSpeed } from './hero';
import { heroFromKit, kitOf } from './kit';
import { NO_MODS } from './mods';
import { roomSpec } from './rooms';
import type { BossId, RoomSpec } from './types';
import { AREA_CAP, H, KIND, addFoe, createWorld, type World } from './world';

/** Whoever stands still for so long after every new picture still finds a way out. */
export const STILL = 18;
/** Somebody who takes the shortest way each time and thinks no further reacts in so many ticks. */
const PERSON = 15;
const SLOWEST = walkSpeed(70);
/** Directions that are tried, all straight on. */
const WAYS = 32;

export interface ProofJob {
  readonly boss: BossId;
  readonly step: BossStep;
  /** Percent of the usual warnings. */
  readonly warnPct: number;
}

export interface Proof {
  /** Pairs of places, of the boss and of you. */
  cases: number;
  /** So long you can always stand still and then walk out of the first part. */
  still: number;
  /** Of two parts: cases without a way out of both after standing {@link STILL} ticks each time. */
  caught: number;
  /** Of two parts: cases in which the shortest way each time, after 15 ticks, ends in a hit. */
  careless: number;
  /** A case of the first problem, or the one with the least time: boss x, y, you x, y in units. */
  worst: readonly number[];
}

/** Every step that differs from the others, of all bosses, in both phases and from the start. */
export function proofSteps(): { boss: BossId; step: BossStep }[] {
  return BOSSES.flatMap(({ slug, order, fromStart = [] }: BossDef) => {
    const seen = new Set<string>();
    return [...order.flat(), ...fromStart].flatMap((step) => {
      const name = stepName(step);
      if (seen.has(name)) return [];
      seen.add(name);
      return [{ boss: slug, step }];
    });
  });
}

export function stepName({ first, then }: BossStep): string {
  return then ? `${first}, then ${then}` : first;
}

/* ----------------------------------------------------------------- walking */

/** Whoever is walking right now. */
const xs = new Int32Array(1);
const ys = new Int32Array(1);

function put(x: number, y: number): void {
  xs[0] = x;
  ys[0] = y;
}

function walk(room: RoomSpec, way: number, ticks = 1): void {
  const angle = way * (256 / WAYS);
  const dx = along(SLOWEST, cos256(angle));
  const dy = along(SLOWEST, sin256(angle));
  for (let t = 0; t < ticks; t++) moveCircle(room, xs, 0, ys, 0, dx, dy, HERO_RADIUS);
}

/** Whether one of the areas `from` to `to` would hit the walker here. */
function isIn(w: World, from: number, to: number): boolean {
  for (let i = from; i < to; i++) if (touches(w, i, xs[0]!, ys[0]!, HERO_RADIUS)) return true;
  return false;
}

/** Results of {@link shortest}. */
let steps = 0;
let along32 = 0;

/** The shortest straight way from (x, y) out of the areas; says whether there is one in time. */
function shortest(w: World, from: number, to: number, x: number, y: number, most: number): boolean {
  put(x, y);
  steps = along32 = 0;
  if (!isIn(w, from, to)) return true;
  let best = most + 1;
  for (let way = 0; way < WAYS; way++) {
    put(x, y);
    for (let n = 1; n < best; n++) {
      walk(w.room, way);
      if (isIn(w, from, to)) continue;
      best = n;
      along32 = way;
    }
  }
  steps = best;
  return best <= most;
}

/* --------------------------------------------------------------- two parts */

/** What both players of a pair need to know. */
interface Pair {
  readonly w: World;
  readonly boss: number;
  readonly then: BossPattern;
  /** Ticks of the first part, how many areas it has, and when the second appears. */
  readonly first: number;
  readonly areas: number;
  readonly after: number;
}

/** The second part appears while the walker is where it is. Returns its first free area. */
function layThen({ w, boss, then, areas }: Pair): number {
  for (let i = areas; i < AREA_CAP; i++) w.area.shape[i] = 0;
  w.h[H.x] = xs[0]!;
  w.h[H.y] = ys[0]!;
  if (layPattern(w, boss, then) === 0) throw new Error('no place for the second part');
  return countAreas(w);
}

function countAreas({ area }: World): number {
  const free = area.shape.indexOf(0);
  return free < 0 ? AREA_CAP : free;
}

/**
 * Whether there is a way through both parts for somebody who stands still for {@link STILL} ticks
 * after each picture, walks straight out of the first, waits, and walks straight out of the second.
 */
function hasWay(pair: Pair, x: number, y: number): boolean {
  const { w, first, areas, after } = pair;
  for (let way = 0; way < WAYS; way++) {
    put(x, y);
    let took = 0;
    while (isIn(w, 0, areas) && took < first - STILL) {
      walk(w.room, way);
      took++;
    }
    if (isIn(w, 0, areas)) continue;
    const [safeX, safeY] = [xs[0]!, ys[0]!];
    // Once more, to where he is when the second part appears: before he moves in that tick.
    put(x, y);
    walk(w.room, way, Math.min(took, Math.max(0, after - 1 - STILL)));
    const end = layThen(pair);
    const last = after + w.area.windup[areas]!;
    if (leaves(pair, end, safeX, safeY, Math.max(after + STILL, STILL + took), last)) return true;
    // Already outside: every way is the same.
    if (took === 0) return false;
  }
  return false;
}

/** From a place outside the first part out of the second, at once or a little later. */
function leaves(pair: Pair, end: number, x: number, y: number, ready: number, last: number) {
  const { w, first, areas } = pair;
  put(x, y);
  if (!isIn(w, areas, end)) return true;
  for (let start = ready; start <= Math.max(ready, first); start += 4) {
    for (let way = 0; way < WAYS; way++) {
      put(x, y);
      for (let t = start + 1; t <= last; t++) {
        walk(w.room, way);
        const inFirst = t <= first && isIn(w, 0, areas);
        if (t === first && inFirst) break;
        if (!inFirst && !isIn(w, areas, end)) return true;
      }
    }
  }
  return false;
}

/** Whether somebody gets through who always takes the shortest way out of all he can see. */
function getsThrough(pair: Pair, x: number, y: number): boolean {
  const { w, first, areas, after } = pair;
  if (!shortest(w, 0, areas, x, y, first - PERSON)) return false;
  const way = along32;
  let left = steps;
  put(x, y);
  const before = Math.min(left, Math.max(0, after - 1 - PERSON));
  walk(w.room, way, before);
  left -= before;
  const end = layThen(pair);
  const last = after + w.area.windup[areas]!;
  // He goes on until he has understood the second picture.
  const more = Math.min(left, PERSON);
  walk(w.room, way, more);
  left -= more;
  const now = after + PERSON;
  const [nowX, nowY] = [xs[0]!, ys[0]!];
  if (now < first) {
    if (shortest(w, 0, end, nowX, nowY, first - now)) return true;
    // Not out of both at once: first out of the one that hits first.
    if (now + left > first) return false;
    put(nowX, nowY);
    walk(w.room, way, left);
    return shortest(w, areas, end, xs[0]!, ys[0]!, last - first);
  }
  return left === 0 && shortest(w, areas, end, nowX, nowY, last - now);
}

/* --------------------------------------------------------------- the search */

/** Every place of a grid with room for you, those that lean on the outer walls among them. */
function yourPlaces(room: RoomSpec, grid: number): [number, number][] {
  const inside = (value: number, tiles: number) =>
    Math.max(TILE + HERO_RADIUS, Math.min((tiles - 1) * TILE - HERO_RADIUS, value));
  return places(room, grid).flatMap(([gx, gy]): [number, number][] => {
    const [x, y] = [inside(gx, room.w), inside(gy, room.h)];
    return heroFits(room, x, y) ? [[x, y]] : [];
  });
}

function heroFits({ solid, w, h }: RoomSpec, x: number, y: number): boolean {
  const near = (value: number, tile: number) =>
    value - Math.max(tile * TILE, Math.min((tile + 1) * TILE, value));
  return !Array.from({ length: w * h }, (_, tile) => tile).some((tile) => {
    if (solid[tile] === 0) return false;
    const [dx, dy] = [near(x, tile % w), near(y, Math.floor(tile / w))];
    return dx * dx + dy * dy < HERO_RADIUS * HERO_RADIUS;
  });
}

function places(room: RoomSpec, grid: number): [number, number][] {
  const all: [number, number][] = [];
  for (let y = TILE; y < room.h * TILE; y += grid) {
    for (let x = TILE; x < room.w * TILE; x += grid) all.push([x, y]);
  }
  return all;
}

/** A place of the boss and one of you, x and y in units. */
export type ProofCase = readonly [bossX: number, bossY: number, x: number, y: number];

function roomOf({ boss, warnPct }: ProofJob): RoomSpec {
  const zone = BOSSES.findIndex(({ slug }) => slug === boss);
  return roomSpec({ room: zone * 5 + 4, kind: 'boss', risk: 0, warnPct }, 'proof');
}

/**
 * `grid`: units between two places, of the boss and of you. `quarter`: the boss stands only in the
 * top left part, which says as much, because the rooms of the bosses are the same mirrored. A grid
 * that divides the tile leaves out the places between, so take one that does not as well.
 */
export function prove(job: ProofJob, grid = TILE, quarter = false): Proof {
  const room = roomOf(job);
  return proveCases(job, casesOf(room, PATTERNS[job.step.first], grid, quarter));
}

function* casesOf(
  room: RoomSpec,
  first: BossPattern,
  grid: number,
  quarter: boolean,
): Generator<ProofCase> {
  // A leap goes to you, wherever it starts.
  const from = isLeap(first.id)
    ? [[(room.w * TILE) / 2, (room.h * TILE) / 2] as const]
    : places(room, grid).filter(
        ([x, y]) =>
          bossFits(room, x, y) &&
          (!quarter || (x <= (room.w * TILE) / 2 && y <= (room.h * TILE) / 2)),
      );
  const yours = yourPlaces(room, grid);
  for (const [bossX, bossY] of from) {
    for (const [x, y] of yours) {
      const square = (bossX - x) * (bossX - x) + (bossY - y) * (bossY - y);
      if (first.reach > 0 && square > first.reach * first.reach && !isLeap(first.id)) continue;
      yield [bossX, bossY, x, y];
    }
  }
}

/** The same for places you name. */
export function proveCases(job: ProofJob, cases: Iterable<ProofCase>): Proof {
  const { boss, step } = job;
  const w = createWorld(roomOf(job), heroFromKit(kitOf(105)!, NO_MODS, 1, false), 'proof');
  const i = addFoe(w, KIND[boss], BOSSES.find(({ slug }) => slug === boss)!.species, 0, 0, 1);
  const first = PATTERNS[step.first];
  const then = step.then ? PATTERNS[step.then] : null;
  const proof: Proof = { cases: 0, still: 999, caught: 0, careless: 0, worst: [] };
  for (const one of cases) {
    const [bossX, bossY, x, y] = one;
    w.area.shape.fill(0);
    w.foe.x[i] = bossX;
    w.foe.y[i] = bossY;
    w.h[H.x] = x;
    w.h[H.y] = y;
    const ticks = layPattern(w, i, first);
    if (ticks === 0) throw new Error(`no place for ${step.first} at ${x}, ${y}`);
    proof.cases++;
    const areas = countAreas(w);
    const still = shortest(w, 0, areas, x, y, ticks) ? ticks - steps : -1;
    if (still < proof.still) {
      proof.still = still;
      if (proof.caught + proof.careless === 0) proof.worst = one;
    }
    if (!then) continue;
    const pair = { w, boss: i, then, first: ticks, areas, after: step.after ?? ticks };
    const isCaught = !hasWay(pair, x, y);
    const isCareless = !getsThrough(pair, x, y);
    if ((isCaught || isCareless) && proof.caught + proof.careless === 0) proof.worst = one;
    if (isCaught) proof.caught++;
    if (isCareless) proof.careless++;
  }
  return proof;
}
