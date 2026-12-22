/** What a scene is made of: the shared language of the scene builder and both renderers. */
import { TILE_PX, type SheetId } from './atlas';

/** Copy a rectangle of a sheet to a map position (map pixels). */
export interface SpriteOp {
  readonly s: SheetId;
  readonly sx: number;
  readonly sy: number;
  readonly w: number;
  readonly h: number;
  readonly x: number;
  readonly y: number;
  readonly tint?: number;
}

/** A flat rectangle of one colour (wall panels, rugs). */
export interface SolidOp {
  readonly s: 'solid';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly color: number;
}

export type Op = SpriteOp | SolidOp;

/** A warm or coloured glow that shows as it gets dark. */
export interface Light {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly color: number;
  /** Glows by day too (crystals, braziers). */
  readonly always?: boolean;
  /** How strong at most (0 to 1, default 0.75). */
  readonly power?: number;
}

export interface ScenePlan {
  /** Ground, patches and water: nothing ever walks behind it. */
  readonly ground: Op[];
  /** Everything standing on the ground, drawn below the walkers, top rows first. */
  readonly decor: Op[];
  /** Crowns and roofs that reach above their solid tiles: drawn over the walkers. */
  readonly over: Op[];
  /** Water tiles that shimmer (map tile coordinates); `open` has water on all sides. */
  readonly water: { readonly x: number; readonly y: number; readonly open: boolean; readonly ripple: boolean }[];
  /** Small things that sway: drawn like decor, nudged a pixel now and then. */
  readonly sway: SpriteOp[];
  /** Top-left of every waving flag (map pixels). */
  readonly flags: { readonly x: number; readonly y: number }[];
  readonly lights: Light[];
  /** Tint of the grass tuft that covers the feet on tall grass; null where there is none. */
  readonly cover: SpriteOp | null;
}

export const emptyPlan = (): { -readonly [K in keyof ScenePlan]: ScenePlan[K] } => ({
  ground: [],
  decor: [],
  over: [],
  water: [],
  sway: [],
  flags: [],
  lights: [],
  cover: null,
});

/** `cols × rows` cells of a sheet, starting at (col,row), drawn at map pixel (x,y). */
export function sprite(
  s: SheetId,
  col: number,
  row: number,
  x: number,
  y: number,
  cols = 1,
  rows = 1,
  tint?: number,
): SpriteOp {
  return { s, sx: col * TILE_PX, sy: row * TILE_PX, w: cols * TILE_PX, h: rows * TILE_PX, x, y, tint };
}

export const solid = (x: number, y: number, w: number, h: number, color: number): SolidOp => ({ s: 'solid', x, y, w, h, color });
