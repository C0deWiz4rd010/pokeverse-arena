/**
 * Drawn signs on the sheet of `effect-sheet.ts` that tell of something: what is special about an
 * elite, a hit that a shield stops, a new wave, the end of a room. Each has a shape of its own,
 * because nobody may need the colour. Drawn around (0, 0), at most 30 units each way.
 */
export type Draw = (g: CanvasRenderingContext2D) => void;

const DARK = '#14101f';
const PALE = '#c8ecff';
/** The colour of the rifts, which neither side attacks with. */
const LILAC = '#d9c2ff';
const FULL = Math.PI * 2;

function stroke(g: CanvasRenderingContext2D, path: Path2D, inner: string, width: number): void {
  g.lineCap = g.lineJoin = 'round';
  for (const [color, lineWidth] of [
    [DARK, width + 5],
    [inner, width],
  ] as const) {
    g.strokeStyle = color;
    g.lineWidth = lineWidth;
    g.stroke(path);
  }
}

/** A light plate standing on its tip with a dark sign; the signs of the kinds are light on dark. */
const plate =
  (sign: Draw): Draw =>
  (g) => {
    const path = new Path2D('M0-25L25 0L0 25L-25 0z');
    stroke(g, path, '#fff3d0', 5);
    g.fillStyle = '#fff3d0';
    g.fill(path);
    g.fillStyle = g.strokeStyle = DARK;
    g.lineWidth = 3;
    sign(g);
  };

const filled =
  (path: string): Draw =>
  (g) =>
    g.fill(new Path2D(path));

const SHIELD = 'M0-14l12 4v8c0 8-6 13-12 16c-6-3-12-8-12-16v-8z';

/** One dot that becomes three. */
const split: Draw = (g) => {
  g.stroke(new Path2D('M0-9L-11 7M0-9V9M0-9L11 7'));
  for (const [x, y, r] of [
    [0, -10, 5.5],
    [-11, 6, 4.5],
    [0, 11, 4.5],
    [11, 6, 4.5],
  ] as const) {
    g.beginPath();
    g.arc(x, y, r, 0, FULL);
    g.fill();
  }
};

/** By the foe column `elite`, from 1: swift, shield, split. */
export const ELITE_ART: readonly Draw[] = [
  plate(filled('M5-17L-10 3H-1L-5 17L10-3H1z')),
  plate(filled(SHIELD)),
  plate(split),
];

/** Around an elite for as long as its shield holds. Straight edges: nothing on the floor has them. */
export const bubble: Draw = (g) => {
  const path = new Path2D('M0-27L23-13.5V13.5L0 27L-23 13.5V-13.5z');
  g.fillStyle = 'rgba(200, 236, 255, 0.16)';
  g.fill(path);
  g.strokeStyle = DARK;
  g.lineWidth = 5;
  g.stroke(path);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2.5;
  g.stroke(path);
};

/** Where a guard or a shield stops a hit. */
export const guardSpark: Draw = (g) => {
  const path = new Path2D(SHIELD);
  g.save();
  g.translate(0, 4);
  g.scale(1.3, 1.3);
  stroke(g, path, '#ffffff', 3);
  g.fillStyle = PALE;
  g.fill(path);
  g.restore();
  stroke(g, new Path2D('M-20-14l-7-6M0-21v-7M20-14l7-6'), '#ffffff', 3.5);
};

/** Around you after a perfect dodge and when a room is cleared. */
export const halo: Draw = (g) => {
  const path = new Path2D();
  path.arc(0, 0, 26, 0, FULL);
  stroke(g, path, PALE, 3);
};

/** One wave of a room; a full one has begun. */
export const wavePip =
  (full: boolean): Draw =>
  (g) => {
    const path = new Path2D();
    path.ellipse(0, 0, 22, 15, 0, 0, FULL);
    stroke(g, path, full ? '#ffffff' : LILAC, full ? 4 : 3);
    g.fillStyle = full ? LILAC : DARK;
    g.fill(path);
  };

/** Nobody is left. */
export const tick: Draw = (g) => {
  g.beginPath();
  g.arc(0, 0, 23, 0, FULL);
  g.lineWidth = 6;
  g.strokeStyle = DARK;
  g.stroke();
  g.fillStyle = PALE;
  g.fill();
  g.lineCap = g.lineJoin = 'round';
  g.lineWidth = 7;
  g.stroke(new Path2D('M-11 1L-3 10L12-9'));
};

/** Plain white, to be stretched and coloured into bars. Far from the edge, or the neighbours show it. */
export const solid: Draw = (g) => {
  g.fillStyle = '#ffffff';
  g.fillRect(-16, -16, 32, 32);
};
