/**
 * The few small things the art pack has no tile for, drawn from text bitmaps at runtime: the
 * healing machine, shop signs, the item ball, berries, a torch and the snow on roofs.
 */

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
const BERRIES = [
  '................',
  '................',
  '................',
  '................',
  '................',
  '....kk..........',
  '...krpk...kk....',
  '...krrk..krpk...',
  '....kk...krrk...',
  '..........kk....',
  '.......kk.......',
  '......kypk......',
  '......koyk......',
  '.......kk.......',
  '................',
  '................',
];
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

/** Position of every bitmap on the prop sheet. */
const LAYOUT: readonly (readonly [readonly string[], number, number])[] = [
  [HEALER, 0, 0],
  [CROSS, 16, 0],
  [BALL_SIGN, 32, 0],
  [BALL, 0, 16],
  [BERRIES, 16, 16],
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
];
export const PROPS_WIDTH = 64;
export const PROPS_HEIGHT = 56;
export const ITEM_BALL = { sx: 0, sy: 16 } as const;
export const BERRY_DOTS = { sx: 16, sy: 16 } as const;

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
