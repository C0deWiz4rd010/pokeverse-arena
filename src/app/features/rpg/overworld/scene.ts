/**
 * What to draw where: turns a map and its region theme into a {@link ScenePlan} that both the
 * PixiJS and the canvas renderer draw. Pure; walkability is never decided here.
 */
import { isDepths } from '../../../game/rpg/depths/ids';
import { buildingFor, themeFor, type CaveTheme, type OutdoorTheme, type TreeArt } from '../../../game/rpg/regions';
import { GROW_MS } from '../../../game/rpg/garden';
import type { BerryId, MapDef, Plot, RpgSave, TileKind } from '../../../game/rpg/rpg-types';
import { TILE_PX, blobCell, blobMask, tileHash } from './atlas';
import { drawBuilding, findBuildings } from './buildings';
import { furnishRoom } from './interiors';
import { DRY_BASIN, FLOWERS, FULL_POOL, SOIL_BED, SPARKLES, STAIRWELL, STAR_GLINTS } from './props';
import { emptyPlan, solid, sprite, type Op, type ScenePlan } from './plan';

/** Tiles of scenery beyond the map's edge: enough to fill the widest field. */
export const MARGIN_X = 14;
export const MARGIN_Y = 9;
const CAVE_MARGIN = 8;

/**
 * The tile kind anywhere, map or surroundings: the way out of a map goes straight on, everything
 * else beyond the edge is `outside`.
 */
export function kindAt(map: MapDef, x: number, y: number, outside: TileKind = 'tree'): TileKind {
  const inside = map.tiles[y]?.[x];
  if (inside) return inside;
  for (const w of map.warps) {
    const exit =
      (w.y === 0 && y < 0 && x === w.x) ||
      (w.y === map.height - 1 && y >= map.height && x === w.x) ||
      (w.x === 0 && x < 0 && y === w.y) ||
      (w.x === map.width - 1 && x >= map.width && y === w.y);
    if (exit) return map.tiles[w.y]![w.x]!;
  }
  // a sea that touches the edge goes on beyond it
  const edge = map.tiles[Math.min(Math.max(y, 0), map.height - 1)]?.[Math.min(Math.max(x, 0), map.width - 1)];
  return edge === 'water' ? edge : outside;
}

const NONE_SPENT: ReadonlySet<string> = new Set();

/** The "x,y" of the veins and springs used up on the floor on screen. */
export function spentOn(map: MapDef, save: RpgSave | null): ReadonlySet<string> {
  return isDepths(map.id) ? new Set(save?.depths?.run?.used) : NONE_SPENT;
}

/** A garden plant as it is drawn: a seedling up to half time, then leaves, then fruit. */
export interface GardenPlant {
  readonly x: number;
  readonly y: number;
  readonly stage: 'sprout' | 'leafy' | 'ripe';
  readonly berry: BerryId;
}

/** The plots with something growing in them. */
export function gardenPlants(map: MapDef, plots: readonly (Plot | null)[], now: number): GardenPlant[] {
  return (map.plots ?? []).flatMap((p, i) => {
    const plot = plots[i];
    if (!plot) return [];
    const left = plot.readyAt - now;
    const stage = left <= 0 ? 'ripe' : left <= GROW_MS[plot.berry] / 2 ? 'leafy' : 'sprout';
    return [{ x: p.x, y: p.y, stage, berry: plot.berry }];
  });
}

export function buildScene(map: MapDef, spent: ReadonlySet<string> = NONE_SPENT): ScenePlan {
  const theme = themeFor(map.id);
  if (theme.kind === 'interior') return furnishRoom(map, theme);
  if (theme.kind === 'cave') return caveScene(map, theme, spent);
  return outdoorScene(map, theme);
}

/* ------------------------------------------------------------- outdoors */

function pickTree(trees: readonly TreeArt[], h: number): TreeArt {
  let n = h % trees.reduce((sum, t) => sum + t.weight, 0);
  for (const t of trees) {
    n -= t.weight;
    if (n < 0) return t;
  }
  return trees[0]!;
}

/**
 * Where the 2-tile-wide trees of one row go, given which columns are forest: pairs, packed away from
 * the open side; an odd tree overlaps its neighbour, a lone one is centred on its tile.
 */
export function treeSpots(forest: (x: number) => boolean, from: number, to: number): { x: number; lone: boolean }[] {
  const out: { x: number; lone: boolean }[] = [];
  let x = from;
  while (x <= to) {
    if (!forest(x)) {
      x++;
      continue;
    }
    let end = x;
    while (end < to && forest(end + 1)) end++;
    if (end === x) out.push({ x: x - 0.5, lone: true });
    else if (x === from) {
      for (let i = end - 1; i > x - 2; i -= 2) out.push({ x: Math.max(i, x - 1), lone: false });
    } else {
      for (let i = x; i <= end; i += 2) out.push({ x: Math.min(i, end - 1), lone: false });
    }
    x = end + 1;
  }
  return out.sort((a, b) => a.x - b.x);
}

/**
 * A bed of darker grass with rounded edges (the field sheet's 3×3, read in half tiles so that a
 * single row of grass works too) and two rows of tufts on it.
 */
function tallGrass(plan: ScenePlan, map: MapDef, theme: OutdoorTheme, x: number, y: number): void {
  const tall = (dx: number, dy: number): boolean => map.tiles[y + dy]?.[x + dx] === 'tallgrass';
  const px = x * TILE_PX, py = y * TILE_PX;
  const half = TILE_PX / 2;
  for (const [qx, qy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
    // the quarter of the nine-slice that matches the open sides of this corner
    const col = tall(qx ? 1 : -1, 0) ? 1 : qx ? 2 : 0;
    const row = tall(0, qy ? 1 : -1) ? 1 : qy ? 2 : 0;
    plan.decor.push({
      s: 'field',
      sx: col * TILE_PX + qx * half,
      sy: (theme.bed + row) * TILE_PX + qy * half,
      w: half,
      h: half,
      x: px + qx * half,
      y: py + qy * half,
      tint: theme.bedTint,
    });
  }
  const h = tileHash(x, y);
  const a = theme.tufts[h % theme.tufts.length]!;
  const b = theme.tufts[(h >>> 4) % theme.tufts.length]!;
  for (const [t, dx, dy] of [[a, -1, -7], [b, 2, -1]] as const) {
    plan.decor.push(sprite('detail', t[0], t[1], px + dx, py + dy, 1, 1, theme.tuftTint));
  }
}

/** One of the flower clusters on the prop sheet. */
function flower(h: number): { sx: number; sy: number } {
  const [sx, sy] = FLOWERS[h % FLOWERS.length]!;
  return { sx, sy };
}

function outdoorScene(map: MapDef, theme: OutdoorTheme): ScenePlan {
  const plan = emptyPlan();
  const at = (x: number, y: number): TileKind => kindAt(map, x, y);
  const isPath = (k: TileKind): boolean => k === 'path' || k === 'door';
  const inPatch = (k: TileKind): boolean => (theme.patch.on === 'path' ? isPath(k) : !isPath(k));
  const x0 = -MARGIN_X, x1 = map.width - 1 + MARGIN_X;
  const y0 = -MARGIN_Y, y1 = map.height - 1 + MARGIN_Y;
  const houses = findBuildings(map);
  const busy = (x: number, y: number): boolean =>
    map.warps.some((w) => w.x === x && w.y === y) ||
    map.items.some((i) => i.x === x && i.y === y) ||
    !!map.forage?.some((f) => f.x === x && f.y === y) ||
    !!map.plots?.some((p) => p.x === x && p.y === y);
  const boards = map.board ? [...map.signs, map.board] : map.signs;
  const tuft = theme.tufts[0]!;
  let hasTall = false;
  /** Whether a walker can get next to the columns around a tree. */
  const rim = (x: number, y: number): boolean => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 2; dx++) if (at(x + dx, y + dy) !== 'tree') return true;
    }
    return false;
  };

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const k = at(x, y);
      const h = tileHash(x, y);
      const px = x * TILE_PX, py = y * TILE_PX;
      const speckle = h % 9 === 0 ? theme.speckles[(h >>> 8) % theme.speckles.length]! : theme.base;
      plan.ground.push(sprite('floor', speckle[0], speckle[1], px, py));
      if (inPatch(k)) {
        const [cx, cy] = blobCell(blobMask((dx, dy) => inPatch(at(x + dx, y + dy))));
        const { sheet, block } = theme.patch;
        plan.ground.push(sprite(sheet, block[0] + cx, block[1] + cy, px, py));
      }
      if (k === 'water') {
        const mask = blobMask((dx, dy) => at(x + dx, y + dy) === 'water');
        const [cx, cy] = blobCell(mask);
        plan.ground.push(sprite(theme.starLake ? 'lake' : 'water', theme.water[0] + cx, theme.water[1] + cy, px, py));
        // the ripple frames are painted on the blue of the grass and sand waters only
        plan.water.push({ x, y, open: mask === 255, ripple: theme.water[0] === 0 });
        if (theme.waterGlow && x % 2 === 0 && y % 2 === 0) plan.lights.push({ x: px + 8, y: py + 8, r: 28, color: theme.waterGlow, always: true, power: 0.45 });
      }
    }
  }

  if (theme.starLake) starGlints(plan, map);

  for (let y = y0; y <= y1; y++) {
    const inMapRow = y >= 0 && y < map.height;
    // flat things of the row first: whatever stands on it may cover them
    for (let x = 0; inMapRow && x < map.width; x++) {
      const k = map.tiles[y]![x]!;
      const h = tileHash(x, y);
      const px = x * TILE_PX, py = y * TILE_PX;
      if (k === 'grass' || k === 'sand') {
        if (busy(x, y)) continue;
        if (theme.flowerEvery && (h >>> 3) % theme.flowerEvery === 0) {
          plan.sway.push({ s: 'props', ...flower(h >>> 12), w: TILE_PX, h: TILE_PX, x: px, y: py });
        } else if ((h >>> 5) % theme.scatterEvery === 0) {
          const s = theme.scatter[(h >>> 14) % theme.scatter.length]!;
          plan.decor.push(sprite('detail', s[0], s[1], px, py));
        }
      } else if (k === 'flower') {
        if (theme.planters) plan.decor.push(solid(px, py + 1, TILE_PX, 14, 0x4a5248), solid(px + 1, py + 2, TILE_PX - 2, 11, 0x6b4a36));
        plan.sway.push(
          { s: 'props', ...flower(h), w: TILE_PX, h: TILE_PX, x: px - 3, y: py - 3 },
          { s: 'props', ...flower(h + 1), w: TILE_PX, h: TILE_PX, x: px + 3, y: py + 2 },
        );
      } else if (k === 'tallgrass') {
        hasTall = true;
        tallGrass(plan, map, theme, x, y);
      } else if (k === 'ledge') {
        const left = map.tiles[y]![x - 1] === 'ledge', right = map.tiles[y]![x + 1] === 'ledge';
        const col = left ? (right ? 2 : 3) : right ? 1 : 0;
        const row = theme.ledge === 'brown' ? 7 : 2;
        plan.decor.push({ s: 'relief', sx: col * TILE_PX, sy: row * TILE_PX + 3, w: TILE_PX, h: 13, x: px, y: py + 3 });
      } else if (k === 'rock') {
        plan.decor.push(sprite('nature', theme.rock[0], theme.rock[1], px, py));
      } else if (k === 'bush') {
        plan.decor.push(sprite('nature', theme.bush[0], theme.bush[1], px, py));
      } else if (k === 'stump') {
        plan.decor.push(sprite('nature', 4, 8, px, py));
      } else if (k === 'fence') {
        plan.decor.push(sprite('house', 9, 5, px, py));
      }
    }

    // tilled soil under the garden plots
    for (const p of map.plots ?? []) {
      if (p.y === y) plan.decor.push({ s: 'props', ...SOIL_BED, w: TILE_PX, h: TILE_PX, x: p.x * TILE_PX, y: p.y * TILE_PX });
    }

    // signboards stand where the map's signs and notice board are, whatever the tile below
    for (const s of boards) {
      if (s.y !== y) continue;
      plan.decor.push(sprite('element', 6, 3, s.x * TILE_PX, (s.y - 1) * TILE_PX, 1, 2));
      plan.lights.push({ x: s.x * TILE_PX + 8, y: s.y * TILE_PX, r: 14, color: 0xffe0b0, power: 0.35 });
    }

    // trees of the row
    const far = y < -1 || y > map.height;
    for (const spot of treeSpots((x) => at(x, y) === 'tree', x0, x1)) {
      const tx = Math.floor(spot.x);
      const h = tileHash(tx + 7, y);
      // no grid: every tree leans a few pixels, and deep in the wood the rows are staggered. At the
      // rim they only move up, so the edge of the walkable ground stays where it is.
      const loose = far || !rim(tx, y);
      const px = Math.round(spot.x * TILE_PX) + (loose ? (y & 1) * 8 + (h % 7) - 3 : (h % 5) - 2);
      const py = y * TILE_PX - 8 - ((h >>> 9) % 4) + (loose ? 2 : 0);
      const outside = !inMapRow || tx < -2 || tx > map.width;
      if (outside && theme.boulders.length && (h >>> 6) % 100 < theme.boulderShare * 100) {
        const b = theme.boulders[h % theme.boulders.length]!;
        plan.decor.push(sprite('nature', b[0], b[1], px, py, 2, 2));
        continue;
      }
      const tree = pickTree(theme.trees, h >>> 2);
      const [col, row] = tree.at;
      // only a crown that someone can stand behind is drawn over the walkers
      const shelters = at(tx, y - 1) !== 'tree' || at(tx + 1, y - 1) !== 'tree';
      if (spot.lone || !inMapRow || !shelters) {
        plan.decor.push(sprite(tree.sheet, col, row, px, py, 2, 2, tree.tint));
      } else {
        // the crown reaches over whoever stands behind it, the trunk never does
        plan.over.push(sprite(tree.sheet, col, row, px, py, 2, 1, tree.tint));
        plan.decor.push(sprite(tree.sheet, col, row + 1, px, py + TILE_PX, 2, 1, tree.tint));
      }
    }

    for (const b of houses) {
      if (b.doorY !== y) continue;
      if (b.w === 1 && b.h === 1) {
        caveMouth(plan, b.doorX, b.doorY, theme.ledge);
        continue;
      }
      const to = map.warps.find((w) => w.x === b.doorX && w.y === b.doorY)?.to;
      drawBuilding(plan, b, buildingFor(to), !!theme.snowRoofs);
    }
  }

  // bushes and flowers at the foot of the wood where it faces south: nothing is drawn over them
  // there, so none of them shows up cut in half
  for (let y = 0; y < map.height - 1; y++) {
    for (let x = 0; x < map.width; x++) {
      const h = tileHash(x + 3, y + 11);
      if (map.tiles[y]![x] !== 'tree' || at(x, y + 1) === 'tree' || h % 5 > 1) continue;
      if (boards.some((s) => s.x === x && (s.y === y || s.y === y + 1))) continue;
      if (houses.some((b) => Math.abs(b.doorX - x) <= b.w && Math.abs(b.doorY - y) <= 2)) continue;
      const [col, row] = theme.undergrowth[(h >>> 5) % theme.undergrowth.length]!;
      const px = x * TILE_PX + ((h >>> 9) % 5) - 2, py = y * TILE_PX + 2 + ((h >>> 13) % 3);
      plan.decor.push(sprite('nature', col, row, px, py, 1, 1, theme.tuftTint));
    }
  }

  if (hasTall) {
    plan.cover = { s: 'detail', sx: tuft[0] * TILE_PX, sy: tuft[1] * TILE_PX + 8, w: TILE_PX, h: 8, x: 0, y: 0, tint: theme.tuftTint };
  }
  return plan;
}

/** The two-tile picture of glints and shard, in the middle of the map's lake. */
function starGlints(plan: ScenePlan, map: MapDef): void {
  const lake = map.tiles.flatMap((row, y) => row.flatMap((k, x) => (k === 'water' ? [{ x, y }] : [])));
  if (!lake.length) return;
  const mid = (at: (t: { x: number; y: number }) => number): number => (Math.min(...lake.map(at)) + Math.max(...lake.map(at)) + 1) * (TILE_PX / 2);
  const size = 2 * TILE_PX;
  plan.decor.push({ s: 'props', ...STAR_GLINTS, w: size, h: size, x: mid((t) => t.x) - TILE_PX, y: mid((t) => t.y) - TILE_PX });
}

/** A door without a house: a way into the rock beside it. */
function caveMouth(plan: ScenePlan, x: number, y: number, tone: 'brown' | 'grey'): void {
  const px = x * TILE_PX, py = y * TILE_PX;
  const [col, row] = tone === 'brown' ? [13, 8] : [16, 8];
  // the boulder leans to the right, away from the trail that leads up to it
  plan.decor.push(
    sprite('nature', col, row, px - 4, py - TILE_PX + 1, 2, 2),
    solid(px + 3, py + 4, 10, 11, 0x141b1b),
    solid(px + 4, py + 2, 8, 13, 0x141b1b),
    solid(px + 6, py + 1, 4, 1, 0x141b1b),
  );
}

/* ----------------------------------------------------------------- caves */

/** Rock formations on the volcano sheet: [column, row, rows]. */
const SPIKES: readonly (readonly [number, number, number])[] = [[4, 5, 1], [7, 5, 1], [4, 6, 2], [7, 6, 2]];

const prop = (at: { sx: number; sy: number }, x: number, y: number): Op => ({ s: 'props', ...at, w: TILE_PX, h: TILE_PX, x, y });

/**
 * A crystal vein: a pair of ore rocks with a glint on them, so that it differs in shape from the
 * single shards that only decorate. Broken off, one bare rock is left.
 */
function vein(plan: ScenePlan, theme: CaveTheme, px: number, py: number, spent: boolean): void {
  if (spent) {
    plan.decor.push(sprite('nature', 6, 14, px, py));
    return;
  }
  const crystal = theme.crystals[1]!;
  plan.decor.push(
    sprite('nature', crystal[0], crystal[1], px + 2, py - 8),
    sprite('nature', 4, 15, px - 4, py - 2),
    sprite('nature', 5, 15, px + 4, py + 1),
    prop(SPARKLES, px, py - 7),
  );
  plan.lights.push({ x: px + 8, y: py + 6, r: 34, color: 0x5ab8ff, always: true });
}

/** A round pool in a rim of stone, full or dry. */
function spring(plan: ScenePlan, px: number, py: number, spent: boolean): void {
  plan.decor.push(prop(spent ? DRY_BASIN : FULL_POOL, px, py));
  if (!spent) plan.lights.push({ x: px + 8, y: py + 8, r: 22, color: 0x9ae8ff, always: true });
}

/** The way out of a floor: two rails and three rungs in white light. */
function ladder(plan: ScenePlan, px: number, py: number): void {
  plan.decor.push(solid(px + 3, py - 4, 2, 19, 0xd8b078), solid(px + 11, py - 4, 2, 19, 0xd8b078));
  for (const row of [0, 5, 10]) plan.decor.push(solid(px + 5, py + row, 6, 2, 0xf0d0a0));
  plan.lights.push({ x: px + 8, y: py + 4, r: 34, color: 0xffffff, always: true });
}

function caveScene(map: MapDef, theme: CaveTheme, spent: ReadonlySet<string>): ScenePlan {
  const plan = emptyPlan();
  // no corridor beyond the edge: the rock closes all around, and the way out is drawn below
  const wall = (x: number, y: number): boolean => (map.tiles[y]?.[x] ?? 'wall') === 'wall';
  for (let y = -CAVE_MARGIN; y < map.height + CAVE_MARGIN; y++) {
    for (let x = -CAVE_MARGIN; x < map.width + CAVE_MARGIN; x++) {
      const px = x * TILE_PX, py = y * TILE_PX;
      const h = tileHash(x, y);
      const speckle = h % 6 === 0 ? theme.speckles[(h >>> 8) % theme.speckles.length]! : theme.floor;
      plan.ground.push(sprite('floor', speckle[0], speckle[1], px, py, 1, 1, theme.floorTint));
      if (wall(x, y)) {
        const n = wall(x, y - 1), s = wall(x, y + 1), w = wall(x - 1, y), e = wall(x + 1, y);
        // a plateau: its front face shows where floor lies to the south
        const col = w ? (e ? 2 : 3) : e ? 1 : 0;
        const row = s ? (n ? 1 : 0) : 2;
        // one tone for all the rock: the darkness around the walker does the fading
        plan.ground.push(sprite('volcano', col, row, px, py, 1, 1, theme.wallTint));
        // stalagmites and rubble on top of the rock, clear of the front faces
        if (s && h % 4 === 1) {
          const [c, r, rows] = SPIKES[(h >>> 8) % SPIKES.length]!;
          plan.decor.push(sprite('volcano', c, r, px, py - (rows - 1) * TILE_PX * 0.5, 1, rows, 0xc0c0d0));
        }
        if (s === false && x >= 0 && x < map.width && h % (theme.crystalEvery ?? 3) === 0) {
          const c = theme.crystals[(h >>> 4) % theme.crystals.length]!;
          plan.decor.push(sprite('nature', c[0], c[1], px, py - 3));
          const color = [0xff9a50, 0x5ab8ff, 0xe47ad8, 0x9ae060][theme.crystals.indexOf(c)]!;
          plan.lights.push({ x: px + 8, y: py + 8, r: 24, color, always: true });
        }
      } else if (map.tiles[y]?.[x] === 'floor' && h % 5 === 0) {
        const r = theme.rubble[(h >>> 6) % theme.rubble.length]!;
        plan.decor.push(sprite('nature', r[0], r[1], px, py));
      }
    }
  }
  for (const s of map.signs) {
    const px = s.x * TILE_PX, py = s.y * TILE_PX;
    if (s.text === 'depths:vein') vein(plan, theme, px, py, spent.has(`${s.x},${s.y}`));
    else if (s.text === 'depths:spring') spring(plan, px, py, spent.has(`${s.x},${s.y}`));
    else if (s.text === 'depths:exit') ladder(plan, px, py);
  }
  for (const w of map.warps) {
    if (w.to === '@deeper') {
      plan.decor.push(prop(STAIRWELL, w.x * TILE_PX, w.y * TILE_PX));
      continue;
    }
    // the way out: a gap in the rock below the warp with daylight falling in over the floor
    const px = w.x * TILE_PX, py = (w.y + 1) * TILE_PX;
    plan.ground.push(sprite('floor', theme.floor[0], theme.floor[1], px, py));
    plan.decor.push(
      solid(px - 1, py, 2, TILE_PX, 0x141b1b),
      solid(px + 15, py, 2, TILE_PX, 0x141b1b),
      solid(px + 1, py + 4, 14, 3, 0xd8c8a8),
      solid(px + 1, py + 7, 14, 3, 0xd4dce0),
      solid(px + 1, py + 10, 14, 6, 0xe8f4ff),
    );
    plan.lights.push({ x: px + 8, y: py + 8, r: 30, color: 0xcfe4ff, always: true });
  }
  return plan;
}
