/**
 * The attacks of the bosses as data, and how one of them is laid out on the floor. They all aim at
 * where you are when they appear, and nothing turns or follows afterwards. That each of them can be
 * walked out of, by the slowest Pokémon and without a dodge, is proven in `boss-proof.spec.ts`.
 *
 * All sizes are whole units (a tile is 1024): fractions would take memory whenever they are read.
 */
import { startFoeArea } from './areas';
import { findLanding, landX, landY } from './boss-landing';
import { AREA_SHAPE, typeCode } from './codes';
import type { BossPatternId } from './data/kits';
import { EV, emit } from './events';
import { headingOf } from './fixed';
import { AREA_CAP, H, type World } from './layout';
import { seesYou } from './steer';

export interface BossPattern {
  /** Value of the foe column `pattern`. */
  readonly id: number;
  /** Shape and sizes as in {@link AREA_SHAPE}. */
  readonly shape: number;
  readonly a: number;
  readonly b: number;
  /** One area for each of these directions, counted from the one to you. */
  readonly turns: readonly number[];
  /** Around itself, around you, or where it will land: around you, but with room for a boss. */
  readonly from: 'boss' | 'you' | 'landing';
  /** Ticks of warning before the options of the player count … */
  readonly warn: number;
  /** … and at least so many, whatever makes warnings shorter: you may stand still for 18 of them. */
  readonly least: number;
  readonly power: number;
  /** A type code. */
  readonly type: number;
  /** It starts if you are so close, from middle to middle; 0 = wherever you are. */
  readonly reach: number;
  /** It also has to see you. */
  readonly needsSight: boolean;
}

const { circle, ring, lane } = AREA_SHAPE;
const AT_YOU = [0] as const;
const usual = { b: 0, turns: AT_YOU, from: 'boss', reach: 0, needsSight: false } as const;

export const PATTERNS: Readonly<Record<BossPatternId, BossPattern>> = {
  slam: {
    ...usual,
    id: 1,
    shape: circle,
    a: 2560,
    from: 'landing',
    warn: 66,
    // Four more than usual: out of a corner of the room the way is longest.
    least: 64,
    power: 100,
    type: typeCode('normal'),
    reach: 9216,
  },
  slam2: {
    ...usual,
    id: 2,
    shape: circle,
    a: 2048,
    from: 'landing',
    warn: 60,
    least: 60,
    power: 90,
    type: typeCode('normal'),
  },
  quake: {
    ...usual,
    id: 3,
    shape: ring,
    a: 5120,
    // Seven quarters of a tile and not two: whoever runs round and round the room often went through
    // the middle just when it hit.
    b: 1792,
    warn: 72,
    // Next to a pillar the way takes up to 51 ticks.
    least: 70,
    power: 90,
    type: typeCode('ground'),
    reach: 4864,
  },
  lanes: {
    ...usual,
    id: 4,
    shape: lane,
    a: 10240,
    b: 512,
    // So wide that the outer lanes meet somebody who walks round it further out than its tail reaches.
    turns: [-44, 0, 44],
    warn: 60,
    // Two more than usual: next to it in a corner of the room the way takes 37 ticks.
    least: 56,
    power: 90,
    type: typeCode('ground'),
    reach: 8704,
    needsSight: true,
  },
  cross: {
    ...usual,
    id: 5,
    shape: lane,
    a: 6144,
    b: 512,
    turns: [32, 96, 160, 224],
    from: 'you',
    warn: 60,
    least: 54,
    power: 80,
    type: typeCode('ground'),
  },
  // All around itself, not a cone at you: whoever walks round and round it leaves everything that aims
  // at one spot without ever looking up, and won nine of ten fights that way.
  tail: {
    ...usual,
    id: 6,
    shape: circle,
    a: 2432,
    warn: 72,
    // With it before you, the way out of a corner of the room takes 52 ticks.
    least: 71,
    power: 100,
    type: typeCode('steel'),
    reach: 2816,
  },
  // Six ways, as evenly as whole angles allow. Ghost attacks go through pillars.
  star: {
    ...usual,
    id: 7,
    shape: lane,
    a: 9216,
    b: 460,
    turns: [0, 42, 85, 128, 170, 213],
    warn: 54,
    // Three more than on an even grid: from some places at the walls the way takes 34 ticks.
    least: 52,
    power: 90,
    type: typeCode('ghost'),
    reach: 8704,
  },
  // The second star comes out of the ground under your feet: another one from Giratina itself hit
  // hardly anybody who had just left the first.
  star2: {
    ...usual,
    id: 10,
    shape: lane,
    a: 6144,
    b: 460,
    turns: [26, 77, 128, 179, 230],
    from: 'you',
    warn: 54,
    least: 52,
    power: 90,
    type: typeCode('ghost'),
  },
  ring: {
    ...usual,
    id: 8,
    shape: ring,
    a: 5632,
    b: 2816,
    warn: 66,
    least: 60,
    power: 90,
    type: typeCode('dragon'),
    reach: 5376,
  },
  disc: {
    ...usual,
    id: 9,
    shape: circle,
    a: 2432,
    warn: 66,
    // Next to the blocks in the corners the way takes up to 47 ticks.
    least: 65,
    power: 90,
    type: typeCode('dragon'),
    reach: 2816,
  },
};

/** Whether this pattern makes the boss leap. */
export function isLeap(id: number): boolean {
  return id === PATTERNS.slam.id || id === PATTERNS.slam2.id;
}

/** The largest pattern needs so many areas, and none starts with fewer free ones. */
export const AREAS_NEEDED = 6;

function hasRoom({ area }: World): boolean {
  let free = 0;
  for (let i = 0; i < AREA_CAP; i++) if (area.shape[i] === 0) free++;
  return free >= AREAS_NEEDED;
}

/** Whether the pattern may start from where boss `i` stands. */
export function reaches(w: World, i: number, { reach, needsSight }: BossPattern): boolean {
  if (reach > 0) {
    const dx = w.h[H.x]! - w.foe.x[i]!;
    const dy = w.h[H.y]! - w.foe.y[i]!;
    if (dx * dx + dy * dy > reach * reach) return false;
  }
  return !needsSight || seesYou(w, i);
}

/** Boss `i` announces a pattern. Returns the ticks until it hits, or 0 if there is no place for it. */
export function layPattern(w: World, i: number, pattern: BossPattern): number {
  const { h, foe, area } = w;
  const { shape, a, b, turns, from, warn, least, power, type } = pattern;
  if (!hasRoom(w)) return 0;
  const youX = h[H.x]!;
  const youY = h[H.y]!;
  const toYou = headingOf(youX - foe.x[i]!, youY - foe.y[i]!);
  let x = from === 'boss' ? foe.x[i]! : youX;
  let y = from === 'boss' ? foe.y[i]! : youY;
  if (from === 'landing') {
    if (!findLanding(w.room, youX, youY)) return 0;
    x = landX;
    y = landY;
  }
  let at = 0;
  for (let n = 0; n < turns.length; n++) {
    at = startFoeArea(w, i, shape, x, y, toYou + turns[n]!, a, b, warn, power, type);
    if (area.windup[at]! < least) area.windup[at] = area.windupMax[at] = least;
  }
  foe.heading[i] = toYou;
  foe.pattern[i] = pattern.id;
  emit(w, EV.warn, i, foe.kind[i]!);
  return area.windup[at]!;
}
