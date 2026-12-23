/**
 * The few small things the art pack has no tile for, drawn from text bitmaps at runtime: the
 * healing machine, shop signs, the item ball, a torch, the snow on roofs, the garden's soil and
 * plants, berry clusters, the Depths' pool and stairs, and the crater lake's blue water.
 */
import type { BerryId } from '../../../game/rpg/rpg-types';

/** `.` is transparent; every other letter is a colour of the palette. */
const PALETTE: Record<string, string> = {
  k: '#1a1430',
  w: '#ffffff',
  g: '#c9d2e0',
  d: '#7b879e',
  r: '#e23b4b',
  p: '#ff9aa8',
  b: '#3f7fd0',
  n: '#8ae86a',
  y: '#ffd166',
  o: '#f08a30',
  s: '#dce8f4',
  t: '#7a4a30',
  m: '#e8559c',
  i: '#ffd1e8',
  u: '#9cc8ff',
  l: '#4fa83c',
  e: '#2f6b34',
  a: '#a8e070',
  x: '#3f261c',
  v: '#5f3a28',
  z: '#85563a',
  j: '#aa7650',
  q: '#08070f',
  '1': '#b9b3cc',
  '2': '#847e9c',
  '3': '#57516f',
  '4': '#2e2944',
};

const HEALER = [
  '................',
  '....kkkkkkkk....',
  '...kwwwwwwwwk...',
  '...kwkkkkkkwk...',
  '...kwknnnnkwk...',
  '...kwkkkkkkwk...',
  '..kkwwwwwwwwkk..',
  '.kwwwwwwwwwwwwk.',
  '.kwrrwrrwrrwwwk.',
  '.kwwwwwwwwwwwwk.',
  '.kgrrgrrgrrgggk.',
  '.kggggggggggggk.',
  '.kddddddddddddk.',
  '.kkkkkkkkkkkkkk.',
  '................',
  '................',
];
const CROSS = [
  '................',
  '.....kkkkkk.....',
  '...kkwwwwwwkk...',
  '..kwwwwrrwwwwk..',
  '..kwwwwrrwwwwk..',
  '.kwwwwwrrwwwwwk.',
  '.kwwrrrrrrrrwwk.',
  '.kwwrrrrrrrrwwk.',
  '.kwwwwwrrwwwwwk.',
  '..kwwwwrrwwwwk..',
  '..kgwwwrrwwwgk..',
  '...kkggggggkk...',
  '.....kkkkkk.....',
  '................',
  '................',
  '................',
];
const BALL_SIGN = [
  '................',
  '.....kkkkkk.....',
  '...kkbbbbbbkk...',
  '..kbbwwbbbbbbk..',
  '..kbwwbbbbbbbk..',
  '.kbbbbbbbbbbbbk.',
  '.kbbbbkkkkbbbbk.',
  '.kkkkkkwwkkkkkk.',
  '.kwwwwkwwkwwwwk.',
  '..kwwwwkkwwwwk..',
  '..kgwwwwwwwwgk..',
  '...kkggggggkk...',
  '.....kkkkkk.....',
  '................',
  '................',
  '................',
];
const BALL = [
  '................',
  '................',
  '................',
  '................',
  '................',
  '.....kkkkkk.....',
  '....krrrrrrk....',
  '...krwrrrrrrk...',
  '...krrrkkrrrk...',
  '...kkkkwwkkkk...',
  '...kwwwkkwwwk...',
  '....kwwwwwwk....',
  '.....kkkkkk.....',
  '................',
  '................',
  '................',
];
/** Two uneven clusters for a bush; `c` is the skin, `h` the shine. */
const BERRIES = [
  '................',
  '................',
  '.........kk.....',
  '........khck....',
  '........kcckkk..',
  '.........kkkhck.',
  '..........khkck.',
  '..........kcck..',
  '...........kk...',
  '..kk............',
  '.khck...........',
  '.kcckkk.........',
  '..kkkhck........',
  '.....kcck.......',
  '......kk........',
  '................',
];
/** Just out of the earth: two seed leaves. */
const SPROUT = [
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '...kkk....kkk...',
  '..kaaak..kaaak..',
  '..kallk..kllak..',
  '...kklkkkklkk...',
  '.....kkllkk.....',
  '.......ee.......',
  '.......ee.......',
  '................',
  '................',
];
/** Half grown and more: a leafy plant. */
const PLANT = [
  '................',
  '................',
  '......kkk.......',
  '.....kaaak.kk...',
  '..kk.kallkkaak..',
  '.kaakkklekallk..',
  '.kalllkleklek...',
  '..kkllleeeekkk..',
  '...kkkeleeleaak.',
  '..kaaallelllllk.',
  '.kalleeeeleekk..',
  '..kkkkkeeekk....',
  '.......ee.......',
  '......xeex......',
  '................',
  '................',
];
/** The ripe plant's fruit, drawn over {@link PLANT}. */
const FRUIT = [
  '................',
  '................',
  '................',
  '................',
  '.........kk.....',
  '........khck....',
  '...kk...kcck....',
  '..khck...kk.....',
  '..kcck......kk..',
  '...kk......khck.',
  '.......kk..kcck.',
  '......khck..kk..',
  '......kcck......',
  '.......kk.......',
  '................',
  '................',
];
/**
 * A tilled bed seen from above: a dark rim around four ridges, each a broken lit crest over its
 * trough. The crests stop short of the rim, or they read as the slats of a crate.
 */
const SOIL = [
  '................',
  '..xxxxxxxxxxxx..',
  '.xxzzzvzzzzzzxx.',
  '.xvzvvvvvvzvjvx.',
  '.xxxxvvxxxxxxxx.',
  '.xxzzzzzzvzzzxx.',
  '.xvjvvzvvvvvzvx.',
  '.xxxxxxxxvvxxxx.',
  '.xxzvzzzzzzzzxx.',
  '.xvzvvvvzvvjvvx.',
  '.xxxvvxxxxxxxxx.',
  '.xxzzzzzvzzzzxx.',
  '.xvzvjvvvvzvzvx.',
  '.xxxxxxxvvxxxxx.',
  '..xxxxxxxxxxxx..',
  '................',
];
/** A round, stone-rimmed pool. */
const POOL = [
  '................',
  '.....kkkkkk.....',
  '...kk1111g2kk...',
  '..k11kkkkkk22k..',
  '.k1kkbbbbbbkk2k.',
  '.k1kbuussbbbbk2k',
  'k1kbuubbbbbbbk2k',
  'k1kbbbbbbbuubk2k',
  'k1kbbbbbbuussk2k',
  'k11kbbsubbbbk22k',
  '.k1kkbbbbbbkk2k.',
  '.k111kkkkkk222k.',
  '..kk11g2222dkk..',
  '....kkkkkkkk....',
  '................',
  '................',
];
/** The same basin run dry: bare, cracked stone. */
const BASIN = POOL.map((row, y) =>
  y >= 4 && y <= 10 ? row.replace(/[bsu]+/g, (run) => '4'.repeat(run.length)) : row,
).map((row, y) => {
  const cracks: Record<number, readonly number[]> = { 4: [9], 5: [8], 6: [8, 9], 7: [7, 10], 8: [6, 11], 9: [6] };
  return [...row].map((c, x) => (cracks[y]?.includes(x) ? 'q' : c)).join('');
});
/**
 * Steps going down, away from the walker: open at the front, broken stone around the other three
 * sides, each step narrower and darker than the one before until only black is left.
 */
const STAIRS = [
  '.kk22k.kk3k22kk.',
  'k223k32k223k332k',
  'k2qqqqqqqqqqqq3k',
  '.kqqqqqqqqqqqqk.',
  'k3qqqqqqqqqqqq2k',
  'k2qqq333333qqq3k',
  '23qqq444444qqqk.',
  '.kqq44444444qqk2',
  'k2qq33333333qq23',
  '32qq33333333qqk.',
  'k3q4444444444q3k',
  '.kq2222222222q2k',
  'k2q3333333333q32',
  '2344444444444432',
  'k2111111111111k.',
  '.k222222222222k2',
];
const SPARKLE = [
  '................',
  '...w............',
  '..wyw...........',
  '.wywyw..........',
  '..wyw...........',
  '...w............',
  '................',
  '................',
  '................',
  '...........w....',
  '..........wyw...',
  '...........w....',
  '................',
  '................',
  '................',
  '................',
];
/** Glints on the crater lake, around the shard of the star that lies in it. */
const LAKE_SHINE = (() => {
  const rows = Array.from({ length: 32 }, () => Array<string>(32).fill('.'));
  const put = (x: number, y: number, run: string): void => [...run].forEach((c, i) => (rows[y]![x + i] = c));
  for (const [x, y, run] of [[5, 5, 'uusu'], [21, 8, 'usu'], [4, 19, 'usuu'], [20, 24, 'uusuu'], [8, 28, 'su']] as const) put(x, y, run);
  ['...w...', '...w...', '..ywy..', 'wwwwwww', '..ywy..', '...w...', '...y...'].forEach((run, y) =>
    [...run].forEach((c, x) => c !== '.' && put(12 + x, 12 + y, c)),
  );
  return rows.map((row) => row.join(''));
})();

const TORCH = [
  '................',
  '.......k........',
  '......kok.......',
  '.....koyok......',
  '.....koyyok.....',
  '.....koywyk.....',
  '......koyk......',
  '.....kkkkkk.....',
  '.....kdggdk.....',
  '......kttk......',
  '......kttk......',
  '......kttk......',
  '.......kk.......',
  '................',
  '................',
  '................',
];
const CAP_LEFT = [
  '......wwwwwwwwww',
  '....wwwwwwwwwwww',
  '..wwwwwwwwwwwwww',
  '.wwwwwwwwwwwwwww',
  '.wwsswwwwwsswwww',
  '.wss..swws..swws',
  '..s....ss....ss.',
  '................',
];
const CAP_MID = [
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwsswwwwwsswW',
  'swwws..swwws..sw',
  '.sss....sss....s',
  '................',
];
const CAP_RIGHT = CAP_LEFT.map((row) => [...row].reverse().join(''));

/** A cluster of three blossoms in one colour (`c`), with a yellow heart. */
const blossoms = (c: string): readonly string[] =>
  [
    '................',
    '................',
    '.........c......',
    '...c....cyc.....',
    '..cyc....cn.....',
    '...cn.....n.....',
    '....n...........',
    '................',
    '................',
    '.......c........',
    '......cyc.......',
    '.......cn...c...',
    '........n..cyc..',
    '............n...',
    '................',
    '................',
  ].map((row) => row.replace(/c/g, c));

/** Positions of the flower clusters: pink, white, red, blue. */
export const FLOWERS: readonly (readonly [number, number])[] = [[0, 40], [16, 40], [32, 40], [48, 40]];

const FLASK = [
  '................',
  '.....kkkkkk.....',
  '...kkwwwwwwkk...',
  '..kwwwkkkkwwwk..',
  '..kwwwwkkwwwwk..',
  '.kwwwwwkkwwwwwk.',
  '.kwwwwkbbkwwwwk.',
  '.kwwwkbbbbkwwwk.',
  '.kwwkbbbbbbkwwk.',
  '..kwkkkkkkkkwk..',
  '..kgwwwwwwwwgk..',
  '...kkggggggkk...',
  '.....kkkkkk.....',
  '................',
  '................',
  '................',
];
/** A dish on a mast, for the lab's roof. */
const DISH = [
  '................',
  '...kk...........',
  '..kwwkk.........',
  '.kwwwwwkk...r...',
  '.kwwgwwwwk.k....',
  '.kwwwgwwwwk.....',
  '..kwwwgwwk......',
  '...kwwwwk.......',
  '....kkkk........',
  '......kk........',
  '......kk........',
  '.....kddk.......',
  '....kddddk......',
  '................',
  '................',
  '................',
];

/** Skin and shine of each berry, as palette letters. */
const BERRY_INK: Readonly<Record<BerryId, readonly [string, string]>> = {
  'cheri-berry': ['r', 'p'],
  'pecha-berry': ['m', 'i'],
  'oran-berry': ['b', 'u'],
  'leppa-berry': ['o', 'y'],
};
const BERRY_IDS = Object.keys(BERRY_INK) as BerryId[];
const inked = (rows: readonly string[], berry: BerryId): readonly string[] => {
  const [skin, shine] = BERRY_INK[berry];
  return rows.map((row) => row.replace(/c/g, skin).replace(/h/g, shine));
};

/** Position of every bitmap on the prop sheet. */
const LAYOUT: readonly (readonly [readonly string[], number, number])[] = [
  [HEALER, 0, 0],
  [CROSS, 16, 0],
  [BALL_SIGN, 32, 0],
  [BALL, 0, 16],
  [TORCH, 48, 16],
  [CAP_LEFT, 0, 32],
  [CAP_MID, 16, 32],
  [CAP_RIGHT, 32, 32],
  [FLASK, 48, 0],
  [DISH, 32, 16],
  [blossoms('p'), 0, 40],
  [blossoms('w'), 16, 40],
  [blossoms('r'), 32, 40],
  [blossoms('s'), 48, 40],
  [SOIL, 0, 56],
  [SPROUT, 16, 56],
  [PLANT, 32, 56],
  [SPARKLE, 48, 56],
  [POOL, 0, 72],
  [BASIN, 16, 72],
  [STAIRS, 32, 72],
  [LAKE_SHINE, 0, 120],
  ...BERRY_IDS.flatMap((berry, i) => [
    [inked(BERRIES, berry), i * 16, 88] as const,
    [inked(FRUIT, berry), i * 16, 104] as const,
  ]),
];
export const PROPS_WIDTH = 64;
export const PROPS_HEIGHT = 152;
export const ITEM_BALL = { sx: 0, sy: 16 } as const;
export const SOIL_BED = { sx: 0, sy: 56 } as const;
export const SPROUT_PLANT = { sx: 16, sy: 56 } as const;
export const LEAFY_PLANT = { sx: 32, sy: 56 } as const;
export const SPARKLES = { sx: 48, sy: 56 } as const;
export const FULL_POOL = { sx: 0, sy: 72 } as const;
export const DRY_BASIN = { sx: 16, sy: 72 } as const;
export const STAIRWELL = { sx: 32, sy: 72 } as const;
/** Two tiles square. */
export const STAR_GLINTS = { sx: 0, sy: 120 } as const;
/** The berries hanging in a bush; wild bushes show Cheri red. */
export const berryCluster = (berry: BerryId = 'cheri-berry'): { sx: number; sy: number } => ({ sx: BERRY_IDS.indexOf(berry) * 16, sy: 88 });
/** The fruit on a ripe garden plant. */
export const plantFruit = (berry: BerryId): { sx: number; sy: number } => ({ sx: BERRY_IDS.indexOf(berry) * 16, sy: 104 });

export function makePropSheet(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = PROPS_WIDTH;
  canvas.height = PROPS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  for (const [rows, x0, y0] of LAYOUT) {
    rows.forEach((row, y) => {
      [...row].forEach((c, x) => {
        const color = PALETTE[c.toLowerCase()];
        if (!color) return;
        ctx.fillStyle = color;
        ctx.fillRect(x0 + x, y0 + y, 1, 1);
      });
    });
  }
  return canvas;
}

/** The water sheet's violet lake, both of its shades turned to blue. */
const LAKE_INK: readonly (readonly [from: number, to: number])[] = [
  [0xbc84b5, 0x4aa8cc],
  [0xa26a83, 0x2e6f96],
];

/** The water sheet again with blue water; its rim and the ground around it stay as they are. */
export function makeLakeSheet(water: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.drawImage(water, 0, 0);
  const image = ctx.getImageData(0, 0, width, height);
  const d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    const rgb = (d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!;
    const to = LAKE_INK.find(([from]) => from === rgb)?.[1];
    if (to === undefined) continue;
    d[i] = to >> 16;
    d[i + 1] = (to >> 8) & 0xff;
    d[i + 2] = to & 0xff;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
