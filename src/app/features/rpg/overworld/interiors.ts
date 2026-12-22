/**
 * Rooms: a floor, a framed wall with a tall back wall one row above the map, the furniture that
 * stands on solid tiles (walls and counters) and the flat things (rugs, mats) on walkable ones.
 * Pure.
 */
import type { InteriorDecor, InteriorTheme } from '../../../game/rpg/regions';
import type { MapDef, TileKind } from '../../../game/rpg/rpg-types';
import { TILE_PX, tileHash } from './atlas';
import { solid, sprite, type Op, type ScenePlan, emptyPlan } from './plan';

/** Offset inside a wall frame block (5×5) for a wall tile, from its wall neighbours. */
export function wallCell(
  n: boolean,
  e: boolean,
  s: boolean,
  w: boolean,
  floorEast = true,
  floorNorth = false,
): readonly [number, number] {
  if (n && s && !e && !w) return floorEast ? [0, 1] : [4, 1];
  if (!n && !s) return floorNorth ? [2, 4] : [2, 0];
  if (!n && !e && !s && !w) return [2, 0];
  const row = n ? (s ? 1 : 4) : 0;
  const col = w ? (e ? 2 : 4) : e ? 0 : 2;
  return [col, row];
}

type Plan = ReturnType<typeof emptyPlan>;

export function furnishRoom(map: MapDef, theme: InteriorTheme): ScenePlan {
  const plan = emptyPlan();
  const kind = (x: number, y: number): TileKind | undefined => map.tiles[y]?.[x];
  // the back wall: row -1 is frame, the inner tiles of row 0 are its panel
  const face = (x: number, y: number): boolean => y === 0 && x > 0 && x < map.width - 1;
  const wall = (x: number, y: number): boolean =>
    x >= 0 && x < map.width && (y === -1 || (kind(x, y) === 'wall' && !face(x, y)));
  const [fx, fy] = theme.frame;
  const [floorX, floorY] = theme.floor.at;

  for (let y = -1; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const px = x * TILE_PX, py = y * TILE_PX;
      const t = kind(x, y);
      if (y >= 0 && t !== 'wall') {
        const shade = theme.floor.checker && (x + y) % 2 ? darker(theme.floor.tint ?? 0xffffff) : theme.floor.tint;
        plan.ground.push(sprite(theme.floor.sheet, floorX, floorY, px, py, 1, 1, shade));
      }
      if (face(x, y)) {
        plan.ground.push(
          solid(px, py, TILE_PX, TILE_PX, theme.face),
          solid(px, py + TILE_PX - 4, TILE_PX, 3, theme.trim),
          solid(px, py + TILE_PX - 1, TILE_PX, 1, 0x241a2e),
        );
      } else if (wall(x, y)) {
        const floorish = (tx: number, ty: number): boolean => ty >= 0 && ty < map.height && tx >= 0 && tx < map.width && !wall(tx, ty);
        const [cx, cy] = wallCell(wall(x, y - 1), wall(x + 1, y), wall(x, y + 1), wall(x - 1, y), floorish(x + 1, y), floorish(x, y - 1));
        plan.ground.push(solid(px, py, TILE_PX, TILE_PX, 0x141b1b), sprite('wall', fx + cx, fy + cy, px, py));
      }
      if (t === 'water') {
        pool(plan.ground, map, x, y);
        plan.water.push({ x, y, open: false, ripple: false });
      }
      if (t === 'rug') rug(plan.ground, map, x, y, theme);
      if (t === 'ledge') dais(plan.ground, px, py, theme);
      if (t === 'door') mat(plan.ground, px, py, theme);
      if (t === 'counter') counter(plan, map, x, y);
    }
  }
  DECOR[theme.decor](plan, map);
  return plan;
}

/** A shade darker, channel by channel. */
const darker = (c: number): number =>
  ((((c >> 16) & 255) * 0.93) << 16) | ((((c >> 8) & 255) * 0.93) << 8) | Math.round((c & 255) * 0.93);

/** A tiled pool: water with a stone rim wherever it ends. */
function pool(out: Op[], map: MapDef, x: number, y: number): void {
  const px = x * TILE_PX, py = y * TILE_PX;
  const same = (dx: number, dy: number): boolean => map.tiles[y + dy]?.[x + dx] === 'water';
  out.push(solid(px, py, TILE_PX, TILE_PX, 0x58b8e8));
  out.push(solid(px + 3, py + 5, 6, 1, 0x8ad8f8), solid(px + 8, py + 11, 5, 1, 0x8ad8f8));
  // the far edge shows the pool's depth, the near ones only the rim
  if (!same(0, -1)) out.push(solid(px, py, TILE_PX, 5, 0x2f7ea8), solid(px, py, TILE_PX, 2, 0xe4f4fa), solid(px, py + 2, TILE_PX, 1, 0x1a4a6a));
  if (!same(0, 1)) out.push(solid(px, py + TILE_PX - 2, TILE_PX, 2, 0xe4f4fa), solid(px, py + TILE_PX - 3, TILE_PX, 1, 0x2f7ea8));
  if (!same(-1, 0)) out.push(solid(px, py, 2, TILE_PX, 0xe4f4fa), solid(px + 2, py, 1, TILE_PX, 0x2f7ea8));
  if (!same(1, 0)) out.push(solid(px + TILE_PX - 2, py, 2, TILE_PX, 0xe4f4fa), solid(px + TILE_PX - 3, py, 1, TILE_PX, 0x2f7ea8));
}

/** A rug over one walkable tile, bordered where it ends. */
function rug(out: Op[], map: MapDef, x: number, y: number, theme: InteriorTheme): void {
  const px = x * TILE_PX, py = y * TILE_PX;
  const same = (dx: number, dy: number): boolean => map.tiles[y + dy]?.[x + dx] === 'rug';
  out.push(solid(px, py, TILE_PX, TILE_PX, theme.rug));
  if (!same(0, -1)) out.push(solid(px, py, TILE_PX, 2, theme.rugEdge));
  if (!same(0, 1)) out.push(solid(px, py + TILE_PX - 2, TILE_PX, 2, theme.rugEdge));
  if (!same(-1, 0)) out.push(solid(px, py, 2, TILE_PX, theme.rugEdge));
  if (!same(1, 0)) out.push(solid(px + TILE_PX - 2, py, 2, TILE_PX, theme.rugEdge));
  out.push(solid(px + 7, py + 6, 2, 4, theme.rugEdge), solid(px + 6, py + 7, 4, 2, theme.rugEdge));
}

/** The leader's raised spot. */
function dais(out: Op[], px: number, py: number, theme: InteriorTheme): void {
  out.push(
    solid(px - 2, py + 1, TILE_PX + 4, TILE_PX - 1, 0x241a2e),
    solid(px - 1, py + 2, TILE_PX + 2, TILE_PX - 5, theme.rugEdge),
    solid(px + 2, py + 4, TILE_PX - 4, TILE_PX - 9, theme.rug),
    solid(px - 1, py + TILE_PX - 3, TILE_PX + 2, 2, theme.trim),
  );
}

/** The way out: a doormat with an arrow. */
function mat(out: Op[], px: number, py: number, theme: InteriorTheme): void {
  out.push(
    solid(px + 1, py + 3, TILE_PX - 2, TILE_PX - 4, 0x241a2e),
    solid(px + 2, py + 4, TILE_PX - 4, TILE_PX - 6, theme.rugEdge),
    solid(px + 5, py + 7, 6, 2, theme.trim),
    solid(px + 6, py + 9, 4, 2, theme.trim),
    solid(px + 7, py + 11, 2, 1, theme.trim),
  );
}

function counter(plan: Plan, map: MapDef, x: number, y: number): void {
  const same = (dx: number): boolean => map.tiles[y]?.[x + dx] === 'counter';
  const left = same(-1), right = same(1);
  if (!left && !right) return; // lone counters are furnished by the room
  plan.decor.push(sprite('element', left ? (right ? 3 : 4) : 2, 10, x * TILE_PX, y * TILE_PX + 1));
}

/** Cell of a sheet placed on a tile, optionally nudged by pixels. */
const on = (
  plan: Plan,
  sheet: Parameters<typeof sprite>[0],
  col: number,
  row: number,
  x: number,
  y: number,
  cols = 1,
  rows = 1,
  dx = 0,
  dy = 0,
): void => {
  plan.decor.push(sprite(sheet, col, row, x * TILE_PX + dx, y * TILE_PX + dy, cols, rows));
};

const prop = (plan: Plan, sx: number, sy: number, x: number, y: number, dy = 0): void => {
  plan.decor.push({ s: 'props', sx, sy, w: 16, h: 16, x: x * TILE_PX, y: y * TILE_PX + dy });
};

/** Props on the runtime sheet: [sx, sy]. */
const HEALER = [0, 0] as const, CROSS = [16, 0] as const, BALL_SIGN = [32, 0] as const, TORCH = [48, 16] as const;

const windowAt = (plan: Plan, x: number): void => {
  on(plan, 'house', 0, 3, x, 0, 1, 1, 0, -6);
  plan.lights.push({ x: x * TILE_PX + 8, y: -2, r: 22, color: 0xa9c8ff });
};

const torch = (plan: Plan, x: number, y: number, color = 0xffa040): void => {
  prop(plan, TORCH[0], TORCH[1], x, y);
  plan.lights.push({ x: x * TILE_PX + 8, y: y * TILE_PX + 4, r: 26, color, always: true });
};

/** Banners, statues and torches every gym shares. */
function gymHall(plan: Plan, map: MapDef, banner: number, statue: readonly [number, number]): void {
  for (const x of [3, map.width - 4]) on(plan, 'house', banner, 20, x, -1, 1, 2, 0, 2);
  for (const x of [1, map.width - 3]) on(plan, 'house', statue[0], statue[1], x, -1, 2, 2, 0, -1);
  for (const y of [2, 6]) {
    torch(plan, 0, y);
    torch(plan, map.width - 1, y);
  }
}

const DECOR: Record<InteriorDecor, (plan: Plan, map: MapDef) => void> = {
  center: (plan) => {
    on(plan, 'element', 3, 7, 1, -1, 2, 2, 0, -1);
    on(plan, 'element', 3, 7, 6, -1, 2, 2, 0, -1);
    prop(plan, CROSS[0], CROSS[1], 4, -1, 9);
    windowAt(plan, 3);
    windowAt(plan, 5);
    prop(plan, HEALER[0], HEALER[1], 4, 1, -6);
    on(plan, 'element', 0, 0, 2, 1, 1, 1, 0, -5);
    on(plan, 'element', 2, 0, 6, 1, 1, 1, 0, -5);
    on(plan, 'element', 0, 7, 0, 3, 1, 2);
    on(plan, 'element', 0, 7, 8, 3, 1, 2);
    plan.lights.push({ x: 72, y: 16, r: 30, color: 0xff9db0, always: true });
  },
  mart: (plan) => {
    on(plan, 'element', 8, 7, 1, -1, 2, 2, 0, -1);
    on(plan, 'element', 8, 7, 6, -1, 2, 2, 0, -1);
    prop(plan, BALL_SIGN[0], BALL_SIGN[1], 4, -1, 9);
    windowAt(plan, 3);
    windowAt(plan, 5);
    on(plan, 'element', 0, 0, 2, 1, 1, 1, 0, -5);
    on(plan, 'element', 3, 1, 3, 1, 1, 1, 0, -5);
    on(plan, 'element', 4, 1, 5, 1, 1, 1, 0, -5);
    on(plan, 'element', 5, 0, 6, 1, 1, 1, 0, -5);
    on(plan, 'element', 1, 1, 0, 2);
    on(plan, 'element', 3, 1, 0, 3);
    on(plan, 'element', 6, 1, 8, 2);
    on(plan, 'element', 1, 0, 8, 3);
  },
  lab: (plan) => {
    on(plan, 'element', 8, 7, 1, -1, 2, 2, 0, -1);
    on(plan, 'element', 8, 7, 6, -1, 2, 2, 0, -1);
    windowAt(plan, 4);
    on(plan, 'element', 8, 10, 3, 0, 1, 1, 0, -6);
    on(plan, 'element', 8, 10, 5, 0, 1, 1, 0, -6);
    on(plan, 'element', 2, 6, 2, 1, 1, 1, 0, -6);
    on(plan, 'element', 0, 10, 3, 1, 1, 1, 0, -6);
    on(plan, 'element', 1, 10, 5, 1, 1, 1, 0, -5);
    on(plan, 'element', 2, 6, 6, 1, 1, 1, 0, -6);
    on(plan, 'element', 0, 7, 0, 3, 1, 2);
    on(plan, 'element', 0, 7, 8, 3, 1, 2);
    plan.lights.push({ x: 40, y: 18, r: 20, color: 0x7fe8ff, always: true });
  },
  home: (plan) => {
    // the bed takes the two solid tiles in the left corner
    plan.decor.push(sprite('bed', 12, 3, 16, 16, 1, 2));
    on(plan, 'element', 2, 8, 6, 2);
    on(plan, 'element', 0, 7, 6, 1, 1, 2, 0, -10);
    on(plan, 'element', 3, 7, 5, -1, 2, 2, 0, -1);
    windowAt(plan, 2);
    on(plan, 'element', 8, 10, 3, 0, 1, 1, 8, -5);
    plan.lights.push({ x: 104, y: 36, r: 26, color: 0xffc468 });
  },
  'gym-hive': (plan, map) => {
    gymHall(plan, map, 25, [3, 19]);
    for (const y of [4, 8]) {
      on(plan, 'nature', 1, 10, 0, y);
      on(plan, 'nature', 1, 10, map.width - 1, y);
    }
    on(plan, 'nature', 8, 14, 4, -1, 1, 1, 0, 8);
  },
  'gym-rock': (plan, map) => {
    gymHall(plan, map, 24, [5, 19]);
    for (const [x, y] of [[0, 4], [0, 8], [8, 4], [8, 8]] as const) on(plan, 'nature', 17, 17, x, y);
    on(plan, 'nature', 16, 8, 4, -1, 2, 2, -8, 0);
  },
  'gym-fist': (plan, map) => {
    gymHall(plan, map, 23, [5, 15]);
    plan.decor.push(sprite('house', 4, 4, 56, -9, 2, 1));
    on(plan, 'element', 2, 1, 0, 4);
    on(plan, 'element', 2, 1, map.width - 1, 4);
    on(plan, 'element', 6, 3, 0, 8, 1, 1);
    on(plan, 'element', 6, 3, map.width - 1, 8, 1, 1);
  },
  'gym-tide': (plan, map) => {
    gymHall(plan, map, 27, [3, 21]);
    on(plan, 'nature', 3, 14, 4, -1, 1, 1, 0, 8);
  },
  hall: (plan, map) => {
    for (const x of [1, map.width - 3]) on(plan, 'house', 5, 15, x, -1, 2, 2, 0, -1);
    for (const x of [3, 5]) on(plan, 'house', 28, 20, x, -1, 1, 2, 0, 2);
    for (const y of [2, 7, 10, 13]) {
      torch(plan, 0, y, y === 2 ? 0xb884ff : 0xffa040);
      torch(plan, map.width - 1, y, y === 2 ? 0xb884ff : 0xffa040);
    }
    // the carpet up to the dais, under the walkable column
    for (let y = 1; y < map.height - 2; y++) {
      if (map.tiles[y]?.[4] !== 'floor') continue;
      const h = tileHash(4, y) % 2;
      plan.ground.push(solid(67, y * TILE_PX, 10, TILE_PX, 0x8e2f45), solid(68, y * TILE_PX, 1, TILE_PX, 0xe2bd58), solid(75, y * TILE_PX, 1, TILE_PX, 0xe2bd58), solid(71, y * TILE_PX + 6 + h, 2, 2, 0xe2bd58));
    }
  },
};
