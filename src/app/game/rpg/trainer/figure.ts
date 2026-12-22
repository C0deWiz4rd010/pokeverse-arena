/** The walking figure of a trainer: layers stacked into 16×24 frames, four per direction. Pure. */
import type { Direction } from '../rpg-types';
import { BEARD, GLASSES, HAIR, HATS_ART, HEAD, LEGS_FRONT, LEGS_SIDE, PACK, TOPS_ART, type View } from './figure-parts';
import { blank, mirror, recolour, stamp, type Grid } from './grid';
import type { TrainerLook } from './look';

export const FIGURE_W = 16;
export const FIGURE_H = 24;
/** Frames of a walk cycle: stand, step, stand, the other step. */
export const FIGURE_FRAMES = 4;
/** Row of the top of the head's canvas while standing; the shoes end on the last row. */
const TOP_ROW = 2;

const BARE_LEGS = { p: 's', P: 'S' } as const;

function legs(look: TrainerLook, view: View, frame: number): Grid {
  let grid: Grid;
  if (view === 'left') grid = LEGS_SIDE[frame === 1 ? 1 : frame === 3 ? 2 : 0];
  else grid = frame === 3 ? mirror(LEGS_FRONT[1]) : LEGS_FRONT[frame % 2]!;
  // swimwear is bare all the way down; shorts keep the first rows
  if (look.top === 'swim') return recolour(grid, BARE_LEGS, 1);
  return look.shorts ? recolour(grid, BARE_LEGS, 2) : grid;
}

function compose(look: TrainerLook, view: View, frame: number): Grid {
  const canvas = blank(FIGURE_W, FIGURE_H);
  // the upper body sinks a pixel in mid-stride
  const u = TOP_ROW + (frame % 2);
  stamp(canvas, legs(look, view, frame), TOP_ROW + 16);
  if (look.pack && view === 'left') stamp(canvas, PACK.left, u + 11);
  stamp(canvas, TOPS_ART[look.top][view], u + 11);
  if (look.pack && view !== 'left') stamp(canvas, PACK[view], u + 11);
  stamp(canvas, HEAD[view], u);
  const hat = look.hat === 'none' ? null : HATS_ART[look.hat];
  if (look.hair !== 'none') {
    const crop = hat?.crop ?? 0;
    stamp(canvas, HAIR[look.hair][view].slice(crop), u + crop);
  }
  if (view !== 'up') {
    if (look.beard) stamp(canvas, BEARD[view], u + 9);
    if (look.glasses) stamp(canvas, GLASSES[view], u + 6);
  }
  if (hat) stamp(canvas, hat[view], u - (look.hat === 'beanie' ? 1 : 0));
  return canvas.map((row) => row.join(''));
}

export function composeFigure(look: TrainerLook): Record<Direction, readonly Grid[]> {
  const frames = (view: View): Grid[] => Array.from({ length: FIGURE_FRAMES }, (_, f) => compose(look, view, f));
  const left = frames('left');
  return { down: frames('down'), up: frames('up'), left, right: left.map(mirror) };
}
