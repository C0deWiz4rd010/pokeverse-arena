/**
 * The meadow, the cave and the crater, and what they are made of. Apart from the other themes of
 * `regions.ts`, because Rift Hunter fights in these three and should not load the rest of the world.
 * Coordinates are `[column, row]` on the named sheet of `public/rpg/sheets/`.
 */
import type { CaveTheme, Cell, OutdoorTheme, TreeArt } from './regions';

export const PINE: Cell = [2, 0];
/** Cools the pack's yellow-green crowns to match the spring grass. */
const SPRING = 0xd2fce4;
const ROUND: Cell = [0, 0];
const SMALL: Cell = [6, 8];
export const ROUND_LIGHT: Cell = [16, 0];
const BLOSSOM: Cell = [14, 0];
export const DEAD: Cell = [4, 0];
export const BROWN_BOULDER: Cell = [13, 8];
export const GREY_BOULDER: Cell = [16, 8];

export const tree = (at: Cell, weight = 1, tint?: number): TreeArt => ({ sheet: 'nature', at, weight, tint });

export const MEADOW: OutdoorTheme = {
  kind: 'outdoor',
  undergrowth: [[1, 10], [0, 10], [3, 11], [6, 11]],
  base: [0, 12],
  speckles: [[1, 12], [2, 12], [3, 12], [4, 12]],
  patch: { sheet: 'floor', block: [0, 7], on: 'path' },
  water: [0, 6],
  trees: [tree(ROUND, 3, SPRING), tree(BLOSSOM, 2), tree(ROUND_LIGHT, 2, SPRING), tree(PINE, 3), tree(SMALL, 1, SPRING)],
  boulders: [],
  boulderShare: 0,
  scatter: [[4, 2], [3, 2], [3, 0], [2, 0]],
  scatterEvery: 9,
  flowerEvery: 11,
  tufts: [[3, 2], [0, 2]],
  rock: [17, 17],
  bush: [1, 10],
  ledge: 'brown',
  petal: 0xffc2d6,
  bed: 6,
};

export const ROCKS: OutdoorTheme = {
  ...MEADOW,
  undergrowth: [[17, 17], [3, 10]],
  bedTint: 0xe8d8a0,
  base: [11, 19],
  speckles: [[12, 19], [13, 19], [14, 19], [15, 19]],
  patch: { sheet: 'floor', block: [11, 14], on: 'path' },
  trees: [tree(PINE, 3, 0xc8c8a8), tree(DEAD, 1)],
  boulders: [BROWN_BOULDER, GREY_BOULDER],
  boulderShare: 0.55,
  scatter: [[4, 0], [15, 0], [1, 0], [5, 0]],
  scatterEvery: 7,
  flowerEvery: 0,
  tufts: [[3, 2], [2, 2]],
  tuftTint: 0xd8c890,
  rock: [17, 13],
  bush: [2, 10],
  petal: 0xf3c877,
  bed: 6,
};

/** The first way out of the home town, full of flowers. */
export const ROUTE_1: OutdoorTheme = { ...MEADOW, flowerEvery: 6, trees: [tree(BLOSSOM, 3), tree(ROUND, 3, SPRING), tree(ROUND_LIGHT, 1, SPRING), tree(PINE, 2), tree(SMALL, 1, SPRING)] };

/**
 * Burnt wood and thrown rock around a glowing lake; its water block sits on this ground. The snow's pale
 * grass is scorched to straw on a bed of ash.
 */
export const STARFALL_CRATER: OutdoorTheme = {
  ...ROCKS,
  water: [13, 6],
  waterGlow: 0x8a5ae0,
  starLake: true,
  trees: [tree(DEAD, 3), tree(DEAD, 2, 0x8c7c88), tree(BROWN_BOULDER, 3)],
  boulderShare: 0.6,
  undergrowth: [[17, 17], [4, 9], [15, 18]],
  // the snow's pale grass, scorched to straw on a bed of ash
  tufts: [[3, 3], [0, 3]],
  tuftTint: 0xc8a070,
  bed: 0,
  bedTint: 0xb09498,
  mood: { color: 0xb8a8e0, alpha: 0.45 },
  petal: 0xd8c8ff,
};

export const ROCKY_CAVE: CaveTheme = {
  kind: 'cave',
  floor: [11, 19],
  speckles: [[12, 19], [13, 19], [14, 19], [15, 19]],
  rubble: [[15, 18], [16, 18], [17, 18], [18, 18]],
  crystals: [[0, 14], [1, 14], [2, 14], [3, 14]],
  wallTint: 0x9090a8,
};

/** The Crystal Depths: bluer and denser with crystal, turning violet further down. */
export const DEPTHS: CaveTheme = { ...ROCKY_CAVE, wallTint: 0x5868b8, floorTint: 0x9aa8d8, crystalEvery: 2 };
