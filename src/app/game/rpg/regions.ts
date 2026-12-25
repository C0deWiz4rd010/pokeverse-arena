/**
 * The look of every place: which ground, path, water, trees and buildings a map is drawn with, and
 * the mood laid over it. Pure data, keyed by map id; the renderers' scene plan turns it into art.
 * Coordinates are `[column, row]` on the named sheet of `public/rpg/sheets/`.
 */

import { floorOf, isDepths } from './depths/ids';

export type Cell = readonly [col: number, row: number];

/** A 2×2 (or 2×2 palm) tree; `weight` is how often it grows. */
export interface TreeArt {
  readonly sheet: 'nature' | 'palms';
  readonly at: Cell;
  readonly weight: number;
  readonly tint?: number;
}

/** A blob-autotile patch of one material over the ground (origin of its 11×5 block). */
export interface PatchArt {
  readonly sheet: 'floor' | 'interior';
  readonly block: Cell;
  /** `path`: the path and doorways. `not-path`: everything else (desert sand over the trail). */
  readonly on: 'path' | 'not-path';
}

export interface OutdoorTheme {
  readonly kind: 'outdoor';
  /** Plain ground tile under everything. */
  readonly base: Cell;
  /** Rare ground speckles on the floor sheet. */
  readonly speckles: readonly Cell[];
  readonly patch: PatchArt;
  /** Origin of the water blob block on the water sheet; it must sit on the ground's colour. */
  readonly water: Cell;
  /** The water gives off light of its own. */
  readonly waterGlow?: number;
  /** A still lake: the block's violet water is painted blue, with glints and the star's shard on it. */
  readonly starLake?: boolean;
  readonly trees: readonly TreeArt[];
  /** Boulders that stand among the trees beyond the map's edge: nature cells, 2×2. */
  readonly boulders: readonly Cell[];
  /** Share (0–1) of the trees beyond the edge that are boulders instead. */
  readonly boulderShare: number;
  /** Small growth along the edge of the wood (nature cells). */
  readonly undergrowth: readonly Cell[];
  /** Small flat things sprinkled over open ground (detail cells), one in `scatterEvery` tiles. */
  readonly scatter: readonly Cell[];
  readonly scatterEvery: number;
  /** One in this many open tiles carries a little cluster of flowers; 0 for none. */
  readonly flowerEvery: number;
  /** Tall grass: the row of its bed on the field sheet, its tufts (detail cells) and their tint. */
  readonly bed: number;
  readonly bedTint?: number;
  /** Flower tiles stand in stone planters (paved squares). */
  readonly planters?: boolean;
  readonly tufts: readonly Cell[];
  readonly tuftTint?: number;
  readonly rock: Cell;
  readonly bush: Cell;
  readonly ledge: 'brown' | 'grey';
  /** Snow lies on the roofs. */
  readonly snowRoofs?: boolean;
  /** Multiplied over the whole scene (mist, murk). */
  readonly mood?: { readonly color: number; readonly alpha: number };
  /** Drifting petals or leaves. */
  readonly petal: number;
}

export type InteriorDecor = 'center' | 'mart' | 'lab' | 'home' | 'gym-hive' | 'gym-rock' | 'gym-fist' | 'gym-tide' | 'hall';

export interface InteriorTheme {
  readonly kind: 'interior';
  readonly decor: InteriorDecor;
  /** Plain floor tile and its speckle-free variant, on the interior or water sheet. */
  readonly floor: {
    readonly sheet: 'interior' | 'water';
    readonly at: Cell;
    readonly tint?: number;
    /** Every other tile a shade darker. */
    readonly checker?: boolean;
  };
  /** Origin of the wall frame on the wall sheet. */
  readonly frame: Cell;
  /** Back-wall panel and its trim. */
  readonly face: number;
  readonly trim: number;
  /** Rug and arena-mat colours. */
  readonly rug: number;
  readonly rugEdge: number;
}

export interface CaveTheme {
  readonly kind: 'cave';
  readonly floor: Cell;
  readonly speckles: readonly Cell[];
  /** Flat rubble (nature cells). */
  readonly rubble: readonly Cell[];
  readonly crystals: readonly Cell[];
  readonly wallTint: number;
  /** Multiplied over the floor. */
  readonly floorTint?: number;
  /** One crystal in this many spots; absent = the scene's default. */
  readonly crystalEvery?: number;
}

export type Theme = OutdoorTheme | InteriorTheme | CaveTheme;

/* ------------------------------------------------------------- outdoors */

const PINE: Cell = [2, 0];
/** Cools the pack's yellow-green crowns to match the spring grass. */
const SPRING = 0xd2fce4;
const ROUND: Cell = [0, 0];
const SMALL: Cell = [6, 8];
const ROUND_LIGHT: Cell = [16, 0];
const BLOSSOM: Cell = [14, 0];
const DEAD: Cell = [4, 0];
const GNARLED: Cell = [6, 0];
const SNOW_PINE: Cell = [8, 0];
const SNOW_FIR: Cell = [10, 0];
const SNOW_CROWN: Cell = [12, 0];
const BROWN_BOULDER: Cell = [13, 8];
const GREY_BOULDER: Cell = [16, 8];

const tree = (at: Cell, weight = 1, tint?: number): TreeArt => ({ sheet: 'nature', at, weight, tint });

const MEADOW: OutdoorTheme = {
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

const WOODS: OutdoorTheme = {
  ...MEADOW,
  undergrowth: [[1, 10], [0, 10], [3, 10], [5, 10]],
  base: [11, 12],
  speckles: [[12, 12], [13, 12], [14, 12], [15, 12]],
  patch: { sheet: 'floor', block: [11, 7], on: 'path' },
  trees: [tree(PINE, 6), tree(ROUND_LIGHT, 1, 0xb8d0b0), tree(GNARLED, 1)],
  scatter: [[4, 2], [2, 2], [0, 2], [5, 2]],
  scatterEvery: 9,
  flowerEvery: 29,
  tuftTint: 0xd8e8c8,
  petal: 0x9fd77a,
  bed: 6,
  tufts: [[3, 2], [0, 2]],
};

const ROCKS: OutdoorTheme = {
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

const DESERT: OutdoorTheme = {
  ...MEADOW,
  undergrowth: [[3, 10], [7, 10]],
  base: [0, 5],
  speckles: [[1, 5], [2, 5], [3, 5], [4, 5]],
  patch: { sheet: 'floor', block: [0, 0], on: 'not-path' },
  water: [0, 0],
  trees: [{ sheet: 'palms', at: [0, 0], weight: 3 }, { sheet: 'palms', at: [2, 0], weight: 2 }],
  boulders: [BROWN_BOULDER],
  boulderShare: 0.45,
  scatter: [[14, 0], [6, 0], [4, 0], [5, 0], [1, 0], [13, 0]],
  scatterEvery: 9,
  flowerEvery: 0,
  tufts: [[3, 10], [7, 10]],
  tuftTint: 0xf0b860,
  rock: [17, 13],
  bush: [2, 10],
  petal: 0xf3c877,
  bed: 0,
};

const SWAMP: OutdoorTheme = {
  ...WOODS,
  undergrowth: [[3, 10], [5, 10]],
  trees: [tree(PINE, 3, 0x9cb8a8), tree(DEAD, 3), tree(GNARLED, 2, 0xb0c0a8)],
  scatter: [[5, 2], [0, 1], [6, 2], [5, 0]],
  scatterEvery: 7,
  flowerEvery: 47,
  tuftTint: 0xc0d8b8,
  mood: { color: 0xb4c8cc, alpha: 0.55 },
  petal: 0xa9d6ef,
};

const BOG: OutdoorTheme = {
  ...ROCKS,
  undergrowth: [[3, 10], [5, 10]],
  water: [13, 6],
  trees: [tree(PINE, 2, 0x9cb8a8), tree(DEAD, 3), tree(GNARLED, 2)],
  boulders: [GREY_BOULDER],
  boulderShare: 0.2,
  scatter: [[5, 2], [0, 1], [6, 2], [5, 0]],
  scatterEvery: 6,
  tufts: [[1, 2], [2, 2]],
  tuftTint: 0xc0d0a0,
  bush: [0, 10],
  mood: { color: 0xb4c4d4, alpha: 0.5 },
  petal: 0xa9d6ef,
  flowerEvery: 0,
  bed: 6,
};

const SNOW: OutdoorTheme = {
  ...MEADOW,
  undergrowth: [[10, 13], [11, 13]],
  base: [0, 19],
  speckles: [[1, 19], [2, 19], [3, 19], [4, 19]],
  patch: { sheet: 'floor', block: [0, 14], on: 'path' },
  water: [13, 0],
  // green boughs between the white ones, so a wood reads as trees and not as drifts
  trees: [tree(SNOW_PINE, 3), tree(PINE, 3, 0xa8d0e0), tree(SNOW_FIR, 1)],
  boulders: [GREY_BOULDER],
  boulderShare: 0.15,
  scatter: [[3, 3], [4, 3], [10, 0], [2, 3]],
  scatterEvery: 8,
  flowerEvery: 0,
  tufts: [[3, 3], [0, 3]],
  tuftTint: 0xc0dcd8,
  rock: [11, 13],
  bush: [10, 13],
  ledge: 'grey',
  snowRoofs: true,
  petal: 0xffffff,
  bed: 12,
};

/** Snowed-in mountain village: bare rock under the snowfall. */
const PEAKS: OutdoorTheme = {
  ...ROCKS,
  undergrowth: [[10, 13], [17, 17]],
  trees: [tree(SNOW_PINE, 3), tree(PINE, 2, 0xa8d0e0), tree(SNOW_FIR, 1)],
  boulders: [GREY_BOULDER, BROWN_BOULDER],
  boulderShare: 0.4,
  scatter: [[3, 3], [4, 3], [10, 0], [15, 0]],
  scatterEvery: 5,
  tufts: [[3, 3], [0, 3]],
  tuftTint: 0xc0dcd8,
  ledge: 'grey',
  snowRoofs: true,
  bed: 0,
};

/** The league's city: a paved square in the snow. */
const SUMMIT: OutdoorTheme = {
  ...SNOW,
  undergrowth: [[10, 13], [11, 13]],
  planters: true,
  patch: { sheet: 'interior', block: [11, 6], on: 'path' },
  trees: [tree(SNOW_PINE, 3), tree(PINE, 2, 0xa8d0e0), tree(SNOW_CROWN, 1)],
};

/* ------------------------------------------------------------- interiors */

const room = (
  decor: InteriorDecor,
  floor: InteriorTheme['floor'],
  frame: Cell,
  face: number,
  trim: number,
  rug: number,
  rugEdge: number,
): InteriorTheme => ({ kind: 'interior', decor, floor, frame, face, trim, rug, rugEdge });

const interior = (col: number, row: number, tint?: number, checker?: boolean): InteriorTheme['floor'] => ({
  sheet: 'interior',
  at: [col, row],
  tint,
  checker,
});

const ROCKY_CAVE: CaveTheme = {
  kind: 'cave',
  floor: [11, 19],
  speckles: [[12, 19], [13, 19], [14, 19], [15, 19]],
  rubble: [[15, 18], [16, 18], [17, 18], [18, 18]],
  crystals: [[0, 14], [1, 14], [2, 14], [3, 14]],
  wallTint: 0x9090a8,
};

/** The Crystal Depths: bluer and denser with crystal, turning violet further down. */
export const DEPTHS: CaveTheme = { ...ROCKY_CAVE, wallTint: 0x5868b8, floorTint: 0x9aa8d8, crystalEvery: 2 };
const DEEP_DEPTHS: CaveTheme = { ...DEPTHS, wallTint: 0x7a58b0 };

export const THEMES: Readonly<Record<string, Theme>> = {
  'home-town': MEADOW,
  'route-1': { ...MEADOW, flowerEvery: 6, trees: [tree(BLOSSOM, 3), tree(ROUND, 3, SPRING), tree(ROUND_LIGHT, 1, SPRING), tree(PINE, 2), tree(SMALL, 1, SPRING)] },
  'gym-town': WOODS,
  'route-2': { ...WOODS, scatterEvery: 7 },
  stonehollow: PEAKS,
  'route-3': ROCKS,
  sunreach: DESERT,
  'route-4': SWAMP,
  mistfall: BOG,
  'route-5': SNOW,
  crownspire: SUMMIT,
  cave: ROCKY_CAVE,
  'player-home': room('home', { sheet: 'water', at: [1, 13] }, [0, 0], 0xf3d9b1, 0xa8714a, 0x3f8f7a, 0xf3e2b8),
  center: room('center', interior(1, 1), [0, 0], 0xfbe4e0, 0xd8485a, 0xd8485a, 0xf7d6c8),
  mart: room('mart', interior(12, 1), [5, 0], 0xd8e8f8, 0x3f74b8, 0x3f74b8, 0xcfe0f4),
  lab: room('lab', interior(12, 7, undefined, true), [5, 6], 0xdfe8da, 0x55785a, 0x4a7a86, 0xcfe0d0),
  gym: room('gym-hive', interior(12, 7, 0xe4f4c8, true), [5, 6], 0xb9cf8a, 0x4f7436, 0x5f9a3a, 0xe4d96a),
  gym2: room('gym-rock', interior(1, 13, 0xb8aa9c), [0, 6], 0xbfa98c, 0x6e5644, 0x8a7a6a, 0xd8cbb0),
  gym3: room('gym-fist', interior(1, 7), [5, 0], 0xf1b27a, 0x8c3b2c, 0xc23b32, 0xf2c14e),
  gym4: room('gym-tide', interior(1, 1, 0xb4daf4), [0, 0], 0xbfe0f0, 0x2f7ea8, 0x2f7ea8, 0xd8f2fa),
  // a beach: sand like the desert, with the meadow's green tufts in the dune grass
  'glimmer-cove': {
    ...DESERT,
    tufts: MEADOW.tufts,
    tuftTint: undefined,
    bed: MEADOW.bed,
    petal: 0xbfe8ff,
  },
  // burnt wood and thrown rock around a glowing lake; its water block sits on this ground
  'starfall-crater': {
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
    bed: DESERT.bed,
    bedTint: 0xb09498,
    mood: { color: 0xb8a8e0, alpha: 0.45 },
    petal: 0xd8c8ff,
  },
  'elite-hall': room('hall', interior(12, 13), [0, 6], 0x584a70, 0xd9a93e, 0x8e2f45, 0xe2bd58),
};

/** A map's theme; unknown maps look like the home meadow. */
export function themeFor(mapId: string): Theme {
  if (isDepths(mapId)) return floorOf(mapId) >= 11 ? DEEP_DEPTHS : DEPTHS;
  return THEMES[mapId] ?? MEADOW;
}

export type BuildingStyle = 'center' | 'mart' | 'home' | 'lab' | 'gym-hive' | 'gym-rock' | 'gym-fist' | 'gym-tide' | 'hall';

/** Which house stands around a door, told by where the door leads. */
export function buildingFor(target: string | undefined): BuildingStyle {
  switch (target) {
    case 'center':
    case 'mart':
    case 'lab':
      return target;
    case 'gym':
      return 'gym-hive';
    case 'gym2':
      return 'gym-rock';
    case 'gym3':
      return 'gym-fist';
    case 'gym4':
      return 'gym-tide';
    case 'elite-hall':
      return 'hall';
    default:
      return 'home';
  }
}
