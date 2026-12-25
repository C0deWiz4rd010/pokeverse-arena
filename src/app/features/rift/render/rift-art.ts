/**
 * The picture of a rift out of which somebody will come. Everything about it says that it is no
 * attack: a dark hole seen from the side like the shadows, no stripes, no orange, arrows that point
 * out of it, and a ring that does not grow from the middle but closes in. When the ring reaches the
 * hole, somebody steps out.
 */
import { ART_PX } from '../../../game/rift/fixed';
import type { Pixi } from '../../rpg/overworld/pixi-types';
import type { AreaArt } from './area-art';
import { SheetTextures, newCanvas } from './sheet-textures';

/** Canvas pixels per art pixel. */
const DETAIL = 4;
/** The hole is so many times as wide as whoever comes. It hurts nobody, so it need not fit. */
const WIDER = 1.9;
/** Height of the hole in parts of its width. */
const FLAT = 0.6;
/** Size of the ring in the beginning. */
const RING_FROM = 2.1;
const EDGE = 8;
const FULL = Math.PI * 2;

function oval(r: number): Path2D {
  const path = new Path2D();
  path.ellipse(0, 0, r, r * FLAT, 0, 0, FULL);
  return path;
}

function line(g: CanvasRenderingContext2D, path: Path2D, color: string, width: number): void {
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = '#14081f';
  g.lineWidth = width + 5;
  g.stroke(path);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke(path);
}

function drawHole(g: CanvasRenderingContext2D, r: number): void {
  const deep = g.createRadialGradient(0, 0, 0, 0, 0, r);
  deep.addColorStop(0, '#05030c');
  deep.addColorStop(0.55, '#150a33');
  deep.addColorStop(1, '#43258c');
  line(g, oval(r), '#d9c2ff', 5);
  g.fillStyle = deep;
  g.fill(oval(r));
  g.lineWidth = 2.5;
  g.strokeStyle = 'rgba(217, 194, 255, 0.55)';
  for (const [part, turn] of [
    [0.72, 0.4],
    [0.46, 2.6],
  ] as const) {
    g.beginPath();
    g.ellipse(0, 0, r * part, r * part * FLAT, 0, turn, turn + 4);
    g.stroke();
  }
}

/** Two arrow heads, one over the other: up and out. */
function drawArrows(g: CanvasRenderingContext2D, r: number): void {
  const w = r * 0.5;
  for (const y of [-r * 0.1, -r * 0.75]) {
    const path = new Path2D();
    path.moveTo(-w, y);
    path.lineTo(0, y - w * 0.85);
    path.lineTo(w, y);
    line(g, path, '#ffffff', 6);
  }
}

/** `units`: radius of whoever comes. */
export function drawRift(PIXI: Pixi, units: number): AreaArt {
  const r = (units / ART_PX) * WIDER * DETAIL;
  const w = Math.ceil(2 * r) + 2 * EDGE;
  const h = Math.ceil(2.6 * r) + 2 * EDGE;
  const [canvas, g] = newCanvas(w * 3, h);
  [() => drawHole(g, r), () => line(g, oval(r), '#d9c2ff', 4), () => drawArrows(g, r)].forEach(
    (draw, cell) => {
      g.save();
      g.translate(cell * w + w / 2, h / 2);
      draw();
      g.restore();
    },
  );
  const sheet = new SheetTextures(PIXI, canvas, 'linear');
  const cut = (cell: number) => sheet.cut(cell * w, 0, w, h);
  return {
    base: cut(0),
    grow: [cut(1)],
    rim: cut(2),
    anchorX: 0.5,
    anchorY: 0.5,
    growX: true,
    growY: true,
    growFrom: RING_FROM,
    scale: 1 / DETAIL,
    destroy: () => sheet.destroy(),
  };
}
