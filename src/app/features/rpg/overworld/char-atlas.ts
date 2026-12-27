/**
 * Where a trainer's walk frames lie on their sheet. Apart from the other sheets (`atlas.ts`), because
 * a scene without people, as in Rift Hunter, has no need of the code that draws them.
 */
import { FIGURE_FRAMES, FIGURE_H, FIGURE_W } from '../../../game/rpg/trainer/figure';
import type { Direction } from '../../../game/rpg/rpg-types';
import { SHEET_DIRS } from '../ui/trainer-art';
import { TILE_PX, type Rect } from './atlas';

export const CHAR_WALK_FRAMES = FIGURE_FRAMES;
/** How far a figure reaches above its tile: the feet stand on the tile's lower edge. */
export const CHAR_LIFT = FIGURE_H - TILE_PX;

/** A walk frame on a trainer's sheet (see {@link TrainerArt}). */
export function charFrameRect(dir: Direction, frame: number): Rect {
  return {
    x: SHEET_DIRS.indexOf(dir) * FIGURE_W,
    y: (frame % CHAR_WALK_FRAMES) * FIGURE_H,
    w: FIGURE_W,
    h: FIGURE_H,
  };
}
