/**
 * Turns a trainer's look into canvases, once per look: the walking sheet both renderers and
 * `pv-walker` draw from, and the portrait behind `pv-face`.
 */
import { Injectable } from '@angular/core';
import type { Direction } from '../../../game/rpg/rpg-types';
import { FIGURE_FRAMES, FIGURE_H, FIGURE_W, composeFigure } from '../../../game/rpg/trainer/figure';
import type { Grid } from '../../../game/rpg/trainer/grid';
import type { TrainerLook } from '../../../game/rpg/trainer/look';
import { trainerPalette } from '../../../game/rpg/trainer/palette';
import { PORTRAIT_SIZE, composePortrait } from '../../../game/rpg/trainer/portrait';

/** Columns of a walking sheet, left to right; the rows are the walk frames. */
export const SHEET_DIRS: readonly Direction[] = ['down', 'up', 'left', 'right'];
export const SHEET_W = SHEET_DIRS.length * FIGURE_W;
export const SHEET_H = FIGURE_FRAMES * FIGURE_H;

/** Plenty for a map's cast and a round of trying things on. */
const LIMIT = 96;

interface Picture {
  readonly canvas: HTMLCanvasElement;
  url: string | null;
}

const lookKey = (l: TrainerLook): string =>
  [l.skin, l.hair, l.hairColor, l.hat, l.hatColor, l.top, l.topColor, l.shirtColor, l.legColor, l.shoeColor, l.accent, l.pack, l.eyeColor, l.eyes, l.mouth, l.beard, l.glasses, l.shorts ?? false].join('|');

@Injectable({ providedIn: 'root' })
export class TrainerArt {
  private readonly sheets = new Map<string, Picture>();
  private readonly portraits = new Map<string, Picture>();

  /** 64×96: a column per direction (down, up, left, right), a row per walk frame. */
  sheet(look: TrainerLook): HTMLCanvasElement {
    return this.sheetPicture(look).canvas;
  }

  /** 36×36, transparent around the trainer. */
  portrait(look: TrainerLook): HTMLCanvasElement {
    return this.portraitPicture(look).canvas;
  }

  /** The sheet as a picture address for CSS; empty where there is no canvas to paint on. */
  sheetUrl(look: TrainerLook): string {
    return this.url(this.sheetPicture(look));
  }

  portraitUrl(look: TrainerLook): string {
    return this.url(this.portraitPicture(look));
  }

  private sheetPicture(look: TrainerLook): Picture {
    return this.cached(this.sheets, look, SHEET_W, SHEET_H, (ctx) => {
      const figure = composeFigure(look);
      const colours = trainerPalette(look);
      SHEET_DIRS.forEach((dir, col) => figure[dir].forEach((grid, row) => paint(ctx, grid, colours, col * FIGURE_W, row * FIGURE_H)));
    });
  }

  private portraitPicture(look: TrainerLook): Picture {
    return this.cached(this.portraits, look, PORTRAIT_SIZE, PORTRAIT_SIZE, (ctx) =>
      paint(ctx, composePortrait(look), trainerPalette(look), 0, 0),
    );
  }

  private url(picture: Picture): string {
    if (picture.url === null) picture.url = picture.canvas.getContext('2d') ? picture.canvas.toDataURL() : '';
    return picture.url;
  }

  /** Least recently used goes first. */
  private cached(
    cache: Map<string, Picture>,
    look: TrainerLook,
    width: number,
    height: number,
    draw: (ctx: CanvasRenderingContext2D) => void,
  ): Picture {
    const key = lookKey(look);
    let picture = cache.get(key);
    if (picture) cache.delete(key);
    else {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) draw(ctx);
      picture = { canvas, url: null };
      if (cache.size >= LIMIT) cache.delete(cache.keys().next().value!);
    }
    cache.set(key, picture);
    return picture;
  }
}

function paint(ctx: CanvasRenderingContext2D, grid: Grid, colours: Readonly<Record<string, string>>, left: number, top: number): void {
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const colour = colours[row[x]!];
      if (!colour) continue;
      ctx.fillStyle = colour;
      ctx.fillRect(left + x, top + y, 1, 1);
    }
  });
}
