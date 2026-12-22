/**
 * Whole houses for the roof/house/door rectangles of the ASCII maps: a house as wide as its
 * footprint, two rows of roof and one row of wall with the door on the door tile. Pure.
 */
import type { BuildingStyle } from '../../../game/rpg/regions';
import type { MapDef, TileKind } from '../../../game/rpg/rpg-types';
import { TILE_PX, type SheetId } from './atlas';
import { sprite, type Light, type Op, type ScenePlan } from './plan';

export interface Building {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly doorX: number;
  readonly doorY: number;
}

const PART: ReadonlySet<TileKind> = new Set<TileKind>(['roof', 'house', 'door']);

/** Outdoor buildings: every connected block of roof, house and door tiles, as its rectangle. */
export function findBuildings(map: MapDef): Building[] {
  if (!map.outdoor) return [];
  const seen = new Set<number>();
  const out: Building[] = [];
  const at = (x: number, y: number): boolean => {
    const t = map.tiles[y]?.[x];
    return !!t && PART.has(t);
  };
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (!at(x, y) || seen.has(y * map.width + x)) continue;
      let x1 = x, y1 = y, x0 = x;
      let door: [number, number] | null = null;
      const queue: [number, number][] = [[x, y]];
      seen.add(y * map.width + x);
      while (queue.length) {
        const [cx, cy] = queue.pop()!;
        x0 = Math.min(x0, cx);
        x1 = Math.max(x1, cx);
        y1 = Math.max(y1, cy);
        if (map.tiles[cy]![cx] === 'door') door = [cx, cy];
        for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]] as const) {
          if (!at(nx, ny) || seen.has(ny * map.width + nx)) continue;
          seen.add(ny * map.width + nx);
          queue.push([nx, ny]);
        }
      }
      if (door) out.push({ x: x0, y, w: x1 - x0 + 1, h: y1 - y + 1, doorX: door[0], doorY: door[1] });
    }
  }
  return out;
}

/** A 4-wide house of the pack: its sheet, first column and row; column 1 holds the door. */
interface Facade {
  readonly sheet: SheetId;
  readonly col: number;
  readonly row: number;
  /** Offsets of the door and of a plain middle piece within the four columns. */
  readonly door: number;
  readonly mid: number;
  readonly banner?: number;
  /** A sign board over the door: house sheet cell and width. */
  readonly board?: readonly [col: number, row: number, cols: number];
  readonly badge?: 'cross' | 'ball' | 'flask';
  /** A dish on the roof. */
  readonly dish?: boolean;
}

const FACADES: Record<BuildingStyle, Facade> = {
  center: { sheet: 'house', col: 12, row: 0, door: 1, mid: 2, badge: 'cross' },
  mart: { sheet: 'roofs', col: 0, row: 0, door: 1, mid: 2, badge: 'ball' },
  home: { sheet: 'house', col: 0, row: 0, door: 1, mid: 2 },
  lab: { sheet: 'house', col: 4, row: 0, door: 1, mid: 2, badge: 'flask', dish: true },
  'gym-hive': { sheet: 'roofs', col: 0, row: 3, door: 1, mid: 2, banner: 25 },
  'gym-rock': { sheet: 'house', col: 8, row: 0, door: 1, mid: 2, banner: 24 },
  'gym-fist': { sheet: 'house', col: 12, row: 0, door: 1, mid: 2, banner: 23, board: [4, 4, 2] },
  'gym-tide': { sheet: 'roofs', col: 0, row: 6, door: 1, mid: 2, banner: 27 },
  hall: { sheet: 'house', col: 19, row: 0, door: 2, mid: 1, banner: 28 },
};

/** Which of the facade's four columns stands at position `i` of a `w`-wide house. */
function column(f: Facade, i: number, w: number, door: number): number {
  if (i === door) return f.door;
  if (i === 0) return 0;
  if (i === w - 1) return 3;
  return f.mid;
}

/** Draw one building into the plan. `snow` caps the roof. */
export function drawBuilding(
  plan: Pick<ScenePlan, 'decor' | 'over' | 'flags' | 'lights'>,
  b: Building,
  style: BuildingStyle,
  snow: boolean,
): void {
  const f = FACADES[style];
  const door = b.doorX - b.x;
  // Three rows of art, standing on the door's row.
  const top = b.doorY - 2;
  const layer = (row: number): Op[] => (row < b.y ? plan.over : plan.decor);
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < b.w; i++) {
      layer(top + r).push(sprite(f.sheet, f.col + column(f, i, b.w, door), f.row + r, (b.x + i) * TILE_PX, (top + r) * TILE_PX));
    }
  }
  const roof = layer(top);
  const left = b.x * TILE_PX;
  const middle = b.doorX * TILE_PX;
  if (snow) {
    for (let i = 0; i < b.w; i++) {
      roof.push({ s: 'props', sx: i === 0 ? 0 : i === b.w - 1 ? 32 : 16, sy: 32, w: 16, h: 8, x: left + i * TILE_PX, y: top * TILE_PX + 1 });
    }
  }
  if (f.board) {
    const [col, row, cols] = f.board;
    plan.decor.push(sprite('house', col, row, middle + 8 - (cols * TILE_PX) / 2, (b.doorY - 1) * TILE_PX - 2, cols, 1));
  }
  if (f.badge) {
    const sx = { cross: 16, ball: 32, flask: 48 }[f.badge];
    plan.decor.push({ s: 'props', sx, sy: 0, w: 16, h: 16, x: middle, y: (b.doorY - 1) * TILE_PX - 6 });
  }
  if (f.dish) roof.push({ s: 'props', sx: 32, sy: 16, w: 16, h: 16, x: left + 2, y: top * TILE_PX - 4 });
  if (f.banner !== undefined && b.w >= 5) {
    for (const i of [0, b.w - 1]) plan.decor.push(sprite('house', f.banner, 20, left + i * TILE_PX, (b.doorY - 1) * TILE_PX - 4, 1, 2));
    for (const i of [1, b.w - 2]) plan.flags.push({ x: left + i * TILE_PX, y: (top - 1) * TILE_PX + 6 });
  }

  // a hot core on each window and a soft spill on the ground in front: the roof stays dark
  const window: Light = { x: 0, y: b.doorY * TILE_PX + 9, r: 8, color: 0xffb648, power: 0.9 };
  for (let i = 0; i < b.w; i++) {
    if (i === door) continue;
    plan.lights.push({ ...window, x: left + i * TILE_PX + 8 });
    plan.lights.push({ ...window, x: left + i * TILE_PX + 8, y: b.doorY * TILE_PX + 20, r: 13, power: 0.35 });
  }
  // the lantern over the door and its pool of light on the step
  plan.lights.push({ ...window, x: middle + 8, y: b.doorY * TILE_PX + 1, r: 6, power: 0.8 });
  plan.lights.push({ ...window, x: middle + 8, y: b.doorY * TILE_PX + 19, r: 16, power: 0.4 });
}
