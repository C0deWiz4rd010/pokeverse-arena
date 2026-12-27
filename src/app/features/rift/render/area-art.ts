/**
 * The picture of one attack area: what it covers, its rim and the filling that grows until the hit.
 * Drawn once per size, so that lines keep their width, and used as textures from then on.
 */
import { AREA_SHAPE } from '../../../game/rift/codes';
import { ART_PX, TURN } from '../../../game/rift/fixed';
import type { Pixi, PTexture } from '../../rpg/overworld/pixi-types';
import { SheetTextures, newCanvas } from './sheet-textures';

/** Canvas pixels per art pixel. */
const DETAIL = 2;
/** Room for the rim around the shape; the strong one is wider. */
const EDGE = 5;
const STRONG_EDGE = 8;
const DARK = '#2a0d0a';
/** How strong waves are over the crowd if the rim around them is drawn in full. */
const OVER_THE_CROWD = 0.6;
/** A ring cannot grow by stretching, so it gets this many pictures. */
const RING_STEPS = 5;

/**
 * Whose area it is: an attack of the foes, one of yours, or something that one of your boons does.
 * `ghost` = a lane of the foes that no pillar stops.
 */
export const LOOK = { foe: 0, yours: 1, boon: 2, ghost: 3 } as const;

export interface AreaArt {
  readonly base: PTexture;
  readonly rim: PTexture;
  /** One picture that is stretched, or one per step for a ring. */
  readonly grow: readonly PTexture[];
  /** Where (x, y) of the area lies in the pictures, 0 to 1. */
  readonly anchorX: number;
  readonly anchorY: number;
  /** Which way the filling is stretched. */
  readonly growX: boolean;
  readonly growY: boolean;
  /** Size of the filling in the beginning; it is 1 in the end. */
  readonly growFrom: number;
  /** World size of one canvas pixel. */
  readonly scale: number;
  destroy(): void;
}

/** Outline around (0, 0) that points right; `part` is how far the filling of a ring has come. */
function outline(shape: number, a: number, b: number, part = 1): Path2D {
  const path = new Path2D();
  const full = Math.PI * 2;
  if (shape === AREA_SHAPE.ring) {
    path.arc(0, 0, b + (a - b) * part, 0, full);
    path.closePath();
    path.moveTo(b, 0);
    path.arc(0, 0, b, 0, full);
  } else if (shape === AREA_SHAPE.cone) {
    const half = (Math.min(b, TURN / 2) / TURN) * full;
    path.moveTo(0, 0);
    path.arc(0, 0, a, -half, half);
    path.closePath();
  } else if (shape === AREA_SHAPE.lane) {
    path.rect(0, -b, a, 2 * b);
  } else {
    path.arc(0, 0, a, 0, full);
  }
  return path;
}

/** The same lines twice: a dark one below, so that the light one can be seen on every ground. */
function cased(g: CanvasRenderingContext2D, width: number, light: string): void {
  g.strokeStyle = DARK;
  g.lineWidth = width + 4;
  g.stroke();
  g.strokeStyle = light;
  g.lineWidth = width;
  g.stroke();
}

/** Diagonal lines: the mark of danger that needs no colour. */
function hatch(g: CanvasRenderingContext2D, size: number, strong: boolean): void {
  g.beginPath();
  for (let d = -2 * size; d < 2 * size; d += 14) {
    g.moveTo(d, -size);
    g.lineTo(d + 2 * size, size);
  }
  if (strong) return cased(g, 3, '#ffffff');
  g.strokeStyle = 'rgba(255, 214, 170, 0.55)';
  g.lineWidth = 3;
  g.stroke();
}

/** Wavy lines along a lane instead of straight ones across it. They lie over the pillars too. */
function waves(g: CanvasRenderingContext2D, length: number, half: number, strong: boolean): void {
  g.beginPath();
  for (const y of [-half * 0.42, half * 0.42]) {
    for (let x = 0; x <= length; x += 3) {
      const at = y + Math.sin(x / 7) * half * 0.26;
      if (x) g.lineTo(x, at);
      else g.moveTo(x, at);
    }
  }
  if (strong) return cased(g, 5, '#ffffff');
  g.lineWidth = 3.5;
  g.strokeStyle = 'rgba(255, 226, 246, 0.85)';
  g.stroke();
}

function dots(g: CanvasRenderingContext2D, size: number, color: string): void {
  g.fillStyle = color;
  for (let y = -size, row = 0; y < size; y += 10, row++)
    for (let x = -size + (row % 2) * 6; x < size; x += 12) g.fillRect(x - 1, y - 1, 3, 3);
}

/** By look: what the area covers, and what fills it. A boon is filled with dots instead. */
const COVER = [
  'rgba(255, 84, 40, 0.3)',
  'rgba(150, 215, 255, 0.24)',
  'rgba(150, 215, 255, 0.16)',
  'rgba(230, 40, 130, 0.32)',
];
const FILLING = [
  'rgba(255, 70, 26, 0.62)',
  'rgba(150, 215, 255, 0.4)',
  '',
  'rgba(225, 30, 125, 0.6)',
];

/** With strong outlines a dark ground lies under everything that will hurt, so the lines stand out. */
const STRONG_COVER = 'rgba(16, 8, 24, 0.5)';
const STRONG_FILLING = 'rgba(255, 120, 70, 0.5)';

function drawRim(g: CanvasRenderingContext2D, path: Path2D, foe: boolean, strong: boolean): void {
  g.lineCap = g.lineJoin = 'round';
  if (foe && strong) {
    g.lineWidth = 13;
    g.strokeStyle = DARK;
    g.stroke(path);
    g.lineWidth = 6;
    g.strokeStyle = '#ffffff';
    g.stroke(path);
    return;
  }
  g.lineWidth = foe ? 7 : 5;
  g.strokeStyle = foe ? DARK : 'rgba(12, 30, 60, 0.7)';
  if (!foe) g.setLineDash([1, 9]);
  g.stroke(path);
  g.lineWidth = 3;
  g.strokeStyle = foe ? '#ffffff' : '#c8ecff';
  g.stroke(path);
}

export function drawArea(
  PIXI: Pixi,
  shape: number,
  look: number,
  aUnits: number,
  bUnits: number,
  strong = false,
): AreaArt {
  const ghost = look === LOOK.ghost;
  const foe = ghost || look === LOOK.foe;
  const boon = look === LOOK.boon;
  const a = (aUnits / ART_PX) * DETAIL;
  const b = shape === AREA_SHAPE.cone ? bUnits : (bUnits / ART_PX) * DETAIL;
  const forward = shape === AREA_SHAPE.lane || (shape === AREA_SHAPE.cone && b <= TURN / 4);
  const back = forward ? 0 : a;
  const side = shape === AREA_SHAPE.lane ? b : a;
  const edge = strong ? STRONG_EDGE : EDGE;
  const w = Math.ceil(back + a) + 2 * edge;
  const h = Math.ceil(2 * side) + 2 * edge;
  const steps = shape === AREA_SHAPE.ring ? RING_STEPS : 1;
  const [canvas, g] = newCanvas(w * (2 + steps), h);
  const at = (cell: number, draw: () => void): void => {
    g.save();
    g.translate(cell * w + edge + back, h / 2);
    draw();
    g.restore();
  };
  const whole = outline(shape, a, b);
  at(0, () => {
    g.save();
    g.clip(whole, 'evenodd');
    g.fillStyle = foe && strong ? STRONG_COVER : COVER[look]!;
    g.fillRect(-back, -side, back + a, 2 * side);
    if (ghost) waves(g, a, b, strong);
    else if (foe) hatch(g, a + side, strong);
    else if (!boon) dots(g, a + side, 'rgba(225, 245, 255, 0.6)');
    g.restore();
    drawRim(g, whole, foe, strong);
  });
  at(1, () => {
    // This one lies over the crowd, and strong rims do in full. Strong waves would fill a narrow lane
    // there and hide whoever stands in it, so they stay on the floor.
    if (strong) g.globalAlpha = OVER_THE_CROWD;
    if (ghost) waves(g, a, b, false);
    g.globalAlpha = 1;
    drawRim(g, whole, foe, strong);
  });
  for (let step = 0; step < steps; step++) {
    at(2 + step, () => {
      const filling = outline(shape, a, b, (step + 1) / steps);
      if (boon) {
        // Only the dots, in white: their colour comes with the type.
        g.clip(filling, 'evenodd');
        dots(g, a + side, '#ffffff');
        return;
      }
      g.fillStyle = foe && strong ? STRONG_FILLING : FILLING[look]!;
      g.fill(filling, 'evenodd');
      if (!foe || !strong) return;
      // How far it has come is a line too, and not only a lighter colour.
      g.lineWidth = 5;
      g.strokeStyle = '#ffffff';
      g.stroke(filling);
    });
  }
  const sheet = new SheetTextures(PIXI, canvas, 'linear');
  const cut = (cell: number): PTexture => sheet.cut(cell * w, 0, w, h);
  return {
    base: cut(0),
    rim: cut(1),
    grow: Array.from({ length: steps }, (_, step) => cut(2 + step)),
    anchorX: (edge + back) / w,
    anchorY: 0.5,
    growX: steps === 1,
    growY: steps === 1 && shape !== AREA_SHAPE.lane,
    growFrom: 0,
    scale: 1 / DETAIL,
    destroy: () => sheet.destroy(),
  };
}
