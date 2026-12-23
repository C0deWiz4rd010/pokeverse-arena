/** Paints the world map in the game's pixel style: land, water and roads, with the Ninja world-map sprites. */
import { PLACES, ROADS, ROAD_VIA, type Place } from '../../../game/rpg/travel';

export const MAP_W = 320;
export const MAP_H = 192;
const CELL = 64;
/** The backing canvas is drawn at twice the art size, so scaling down stays clean. */
export const MAP_SCALE = 2;

export const WORLD_SHEET = 'rpg/sheets/worldmap.png';

export const centre = (p: Place): { x: number; y: number } => ({ x: p.col * CELL + CELL / 2, y: p.row * CELL + CELL / 2 });

/** A rectangle of the sheet, in sheet pixels. */
type Cut = readonly [x: number, y: number, w: number, h: number];

const TOWNS: Readonly<Record<string, Cut>> = {
  'home-town': [320, 48, 16, 16],
  'gym-town': [304, 80, 16, 16],
  stonehollow: [320, 80, 16, 16],
  sunreach: [304, 96, 16, 16],
  mistfall: [320, 96, 16, 16],
  crownspire: [336, 112, 32, 16],
  cave: [240, 160, 16, 16],
  'glimmer-cove': [320, 128, 16, 16],
  'starfall-crater': [400, 128, 16, 16],
};
const TREE: Cut = [320, 160, 16, 16];
const ROUND_TREE: Cut = [336, 160, 16, 16];
const PINE: Cut = [368, 160, 16, 16];
const SNOW_TREE: Cut = [384, 160, 16, 16];
const PALM: Cut = [352, 160, 16, 16];
const PEAK: Cut = [400, 48, 16, 16];
const SNOW_PEAK: Cut = [416, 48, 16, 16];
const HILL: Cut = [400, 96, 16, 16];
const ROCKS: Cut = [400, 128, 16, 16];

/** Scenery between the places: [sprite, centre x, centre y]. */
const SCENERY: readonly (readonly [Cut, number, number])[] = [
  [TREE, 14, 12], [ROUND_TREE, 62, 14], [TREE, 96, 8], [PINE, 128, 56], [ROUND_TREE, 96, 62], [TREE, 68, 58],
  [PINE, 160, 12], [ROUND_TREE, 190, 58], [TREE, 162, 62], [HILL, 256, 62], [PEAK, 284, 58], [PEAK, 306, 12],
  [HILL, 260, 92], [ROCKS, 248, 118],
  [PALM, 64, 118], [ROCKS, 98, 122], [PALM, 126, 126], [ROCKS, 162, 120], [HILL, 14, 62],
  [SNOW_PEAK, 164, 138], [SNOW_TREE, 188, 180], [SNOW_PEAK, 204, 140],
  [SNOW_PEAK, 232, 182], [SNOW_PEAK, 236, 140],
];

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string): void {
  ctx.fillStyle = color;
  // stepped corners keep the pixel look
  for (let i = 0; i < r; i += 2) {
    const inset = r - i - 2;
    ctx.fillRect(x + inset, y + i, w - inset * 2, 2);
    ctx.fillRect(x + inset, y + h - i - 2, w - inset * 2, 2);
  }
  ctx.fillRect(x, y + r, w, h - r * 2);
}

/** Water with small waves, then the land in patches that match the weather there. */
function ground(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#5b9bb8';
  ctx.fillRect(0, 0, MAP_W, MAP_H);
  ctx.fillStyle = '#8cc6d6';
  for (let y = 6; y < MAP_H; y += 14) {
    for (let x = (y % 28 === 6 ? 4 : 16); x < MAP_W; x += 28) ctx.fillRect(x, y, 6, 1);
  }
  const land = (x: number, y: number, w: number, h: number, fill: string, shore = '#e6c68b'): void => {
    rounded(ctx, x - 2, y - 2, w + 4, h + 4, 12, shore);
    rounded(ctx, x, y, w, h, 10, fill);
  };
  land(3, 3, 314, 70, '#8aac3f');
  land(3, 60, 314, 74, '#8aac3f');
  land(3, 120, 52, 68, '#6f9a58');
  land(84, 134, 232, 54, '#e9edf0', '#a8b6c0');
  // desert between the hills and the coast
  rounded(ctx, 52, 74, 140, 50, 10, '#dcbb78');
  // bare rock around Stonehollow and its hills; snow belongs to the pass below
  rounded(ctx, 196, 74, 116, 56, 10, '#a89580');
  ctx.fillStyle = '#8c7967';
  for (let y = 80; y < 126; y += 9) {
    for (let x = 202 + (y % 2) * 7; x < 306; x += 17) ctx.fillRect(x, y, 3, 2);
  }
  // the bay at Mistfall
  rounded(ctx, 52, 140, 30, 40, 8, '#5b9bb8');
  // the beach of Glimmer Cove, a patch of sand below the snow line
  rounded(ctx, 76, 140, 42, 42, 8, '#dcbb78');
}

/** One pass lays every road's edge, the next its surface, so the line reads as one piece. */
function roads(ctx: CanvasRenderingContext2D, known: ReadonlySet<string>): void {
  for (const [size, edge] of [[8, true], [4, false]] as const) {
    for (const [a, b] of ROADS) {
      const start = centre(PLACES.find((p) => p.id === a)!);
      const end = centre(PLACES.find((p) => p.id === b)!);
      const via = (ROAD_VIA[`${a}|${b}`] ?? []).map(([x, y]) => ({ x, y }));
      const points = [start, ...via, end];
      const walked = known.has(a) && known.has(b);
      ctx.fillStyle = edge ? '#7a4e33' : walked ? '#f4dcb0' : '#b8a58c';
      for (let i = 1; i < points.length; i++) {
        const from = points[i - 1]!;
        const to = points[i]!;
        const length = Math.hypot(to.x - from.x, to.y - from.y);
        for (let at = 0; at <= length; at += 2) {
          // roads not yet walked are dashed
          if (!walked && at % 10 >= 6) continue;
          const x = Math.round(from.x + ((to.x - from.x) * at) / length);
          const y = Math.round(from.y + ((to.y - from.y) * at) / length) + 4;
          ctx.fillRect(x - size / 2, y - size / 2, size, size);
        }
      }
    }
  }
}

function places(ctx: CanvasRenderingContext2D, sheet: CanvasImageSource, known: ReadonlySet<string>): void {
  for (const p of PLACES) {
    const c = centre(p);
    const cut = TOWNS[p.id];
    if (!cut) {
      // a route: a waypoint stone on the road
      rounded(ctx, c.x - 7, c.y - 3, 14, 14, 6, '#3b2a2a');
      rounded(ctx, c.x - 5, c.y - 1, 10, 10, 4, known.has(p.id) ? '#ffd166' : '#8d8a94');
      continue;
    }
    const [x, y, w, h] = cut;
    ctx.save();
    if (!known.has(p.id)) ctx.filter = 'grayscale(1) brightness(0.45)';
    // the castle is twice as wide as a house: at house scale it would leave the island
    const zoom = w > 16 ? 1.5 : 2;
    ctx.drawImage(sheet, x, y, w, h, c.x - (w * zoom) / 2, c.y + 12 - h * zoom, w * zoom, h * zoom);
    ctx.restore();
  }
}

/** Draw the whole map; places outside `known` are dim silhouettes. */
export function paintWorld(ctx: CanvasRenderingContext2D, sheet: CanvasImageSource, known: ReadonlySet<string>): void {
  ctx.setTransform(MAP_SCALE, 0, 0, MAP_SCALE, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ground(ctx);
  for (const [[x, y, w, h], cx, cy] of SCENERY) ctx.drawImage(sheet, x, y, w, h, cx - w / 2, cy - h / 2, w, h);
  roads(ctx, known);
  places(ctx, sheet, known);
}
