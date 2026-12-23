/**
 * The Adventure's art sheets (CC0 **Ninja Adventure** pack, see public/rpg/LICENSE.md; the people
 * are the project's own, see game/rpg/trainer), the
 * geometry of their cells and the blob autotile layout they share. Pure data and math; both
 * renderers turn it into pixels.
 */
import { ANIMALS_URL, EMOTES_URL } from '../../../game/rpg/cast';
import { FIGURE_FRAMES, FIGURE_H, FIGURE_W } from '../../../game/rpg/trainer/figure';
import { SHEET_DIRS } from '../ui/trainer-art';
import type { Direction } from '../../../game/rpg/rpg-types';

export const TILE_PX = 16;

export const SHEET_URL = {
  floor: 'rpg/sheets/floor.png',
  nature: 'rpg/sheets/nature.png',
  house: 'rpg/sheets/house.png',
  roofs: 'rpg/sheets/roofs.png',
  water: 'rpg/sheets/water.png',
  element: 'rpg/sheets/element.png',
  palms: 'rpg/sheets/palms.png',
  volcano: 'rpg/sheets/volcano.png',
  relief: 'rpg/sheets/relief.png',
  interior: 'rpg/sheets/interior-floor.png',
  wall: 'rpg/sheets/wall.png',
  bed: 'rpg/sheets/bed.png',
  detail: 'rpg/sheets/detail.png',
  field: 'rpg/sheets/field.png',
  ripples: 'rpg/sheets/anim-ripples.png',
  flag: 'rpg/sheets/anim-flag.png',
  animals: ANIMALS_URL,
  emotes: EMOTES_URL,
} as const;

/** `props` and `lake` are drawn at runtime (see props.ts); every other sheet is a file. */
export type SheetId = keyof typeof SHEET_URL | 'props' | 'lake';
export const SHEET_IDS = Object.keys(SHEET_URL) as (keyof typeof SHEET_URL)[];

/* ------------------------------------------------------------- autotiling */

/** Neighbour bits, clockwise from north. */
export const N = 1, NE = 2, E = 4, SE = 8, S = 16, SW = 32, W = 64, NW = 128;

/** Every autotile block is 11 columns wide. */
const BLOB_COLS = 11;

/**
 * The 47 cases of a blob block, as `column + row * 11` inside it. All blocks of the floor, water
 * and interior sheets share this layout.
 */
export const BLOB: Readonly<Record<number, number>> = {
  0: 36, 1: 25, 4: 33, 5: 37, 7: 22, 16: 3, 17: 14, 20: 4, 21: 48, 23: 15, 28: 0, 29: 26,
  31: 11, 64: 35, 65: 40, 68: 34, 69: 41, 71: 39, 80: 7, 81: 51, 84: 8, 85: 52, 87: 42, 92: 6,
  93: 31, 95: 50, 112: 2, 113: 29, 116: 5, 117: 32, 119: 20, 124: 1, 125: 30, 127: 28, 193: 24,
  197: 38, 199: 23, 209: 18, 213: 43, 215: 19, 221: 9, 223: 17, 241: 13, 245: 49, 247: 16,
  253: 27, 255: 12,
};

/** A diagonal neighbour only counts when both sides next to it are there. */
export function blobMask(has: (dx: number, dy: number) => boolean): number {
  const n = has(0, -1), e = has(1, 0), s = has(0, 1), w = has(-1, 0);
  let m = (n ? N : 0) | (e ? E : 0) | (s ? S : 0) | (w ? W : 0);
  if (n && e && has(1, -1)) m |= NE;
  if (s && e && has(1, 1)) m |= SE;
  if (s && w && has(-1, 1)) m |= SW;
  if (n && w && has(-1, -1)) m |= NW;
  return m;
}

/** Column and row of the tile for `mask` inside a blob block. */
export function blobCell(mask: number): readonly [number, number] {
  const i = BLOB[mask] ?? BLOB[255]!;
  return [i % BLOB_COLS, Math.floor(i / BLOB_COLS)];
}

/** Deterministic per-tile hash for sprinkling variants. */
export function tileHash(x: number, y: number): number {
  const h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663);
  return Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
}

/* ------------------------------------------------------------- characters */

export const CHAR_WALK_FRAMES = FIGURE_FRAMES;
/** How far a figure reaches above its tile: the feet stand on the tile's lower edge. */
export const CHAR_LIFT = FIGURE_H - TILE_PX;

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A walk frame on a trainer's sheet (see {@link TrainerArt}). */
export function charFrameRect(dir: Direction, frame: number): Rect {
  return {
    x: SHEET_DIRS.indexOf(dir) * FIGURE_W,
    y: (frame % CHAR_WALK_FRAMES) * FIGURE_H,
    w: FIGURE_W,
    h: FIGURE_H,
  };
}
