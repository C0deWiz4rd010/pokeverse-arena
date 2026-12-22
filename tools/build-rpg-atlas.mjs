/**
 * Builds the Adventure's art under public/rpg/ from the downloaded CC0 packs: picks the used
 * characters, portraits, animals and emotes (src/app/game/rpg/cast.ts) into atlases and copies the
 * tilesets and battle backgrounds. Needs only Playwright's Chromium (canvas).
 *
 *   PW_CHANNEL=chrome node tools/build-rpg-atlas.mjs "<Ninja Adventure - Asset Pack>" "<stealthix dir>"
 */
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { ANIMALS, CAST, EMOTES } from '../src/app/game/rpg/cast.ts';

const [pack, backgrounds] = process.argv.slice(2);
if (!pack || !backgrounds) {
  console.error('usage: node tools/build-rpg-atlas.mjs <ninja pack> <stealthix dir>');
  process.exit(2);
}
const OUT = 'public/rpg';
const CHARS_PER_ROW = 8;
const BUDGET = 1024 * 1024;

const TILESETS = {
  floor: 'TilesetFloor',
  nature: 'TilesetNature',
  house: 'TilesetHouse',
  water: 'TilesetWater',
  relief: 'TilesetRelief',
  element: 'TilesetElement',
  camp: 'tileset_camp',
  worldmap: 'TilesetWorldMap',
  volcano: 'TilesetVolcano',
  'interior-floor': 'Interior/TilesetInteriorFloor',
  wall: 'Interior/TilesetWallSimple',
  bed: 'tileset_bed',
  detail: 'TilesetFloorDetail',
  field: 'TilesetField',
};
const ANIMATED = {
  flower: 'Flower/SpriteSheet16x16',
  ripples: 'Water Ripples/SpriteSheet16x16',
  flag: 'Flag/FlagRed16x16',
};
const BACKDROPS = {
  beach: 'beach_205x122',
  'cave-entrance': 'cave_entrance_256x150',
  cave: 'cave_inside_169x98',
  desert: 'desert_65x36',
  mountains: 'Mountains_Loopable_56x31',
};

const uri = async (file) => `data:image/png;base64,${(await readFile(file)).toString('base64')}`;
async function walk(dir) {
  const all = await readdir(dir, { withFileTypes: true, recursive: true });
  return all.filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name));
}

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const tab = await browser.newPage();

/** Draw `parts` ({ src, sx, sy, w, h, x, y }) onto one transparent canvas and store it as PNG. */
async function atlas(file, width, height, parts) {
  const data = await tab.evaluate(
    async ({ width, height, parts }) => {
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      const ctx = canvas.getContext('2d');
      for (const p of parts) {
        const img = new Image();
        img.src = p.src;
        await img.decode();
        if (p.sx !== undefined) {
          ctx.drawImage(img, p.sx, p.sy, p.w, p.h, p.x, p.y, p.w, p.h);
          continue;
        }
        const sheetRows = Math.floor(img.height / 16);
        // A few townsfolk only have two rows of frames: repeat them.
        const rows = p.rows ?? [null];
        rows.forEach((r, i) => {
          const sy = r === null ? 0 : (r % sheetRows) * 16;
          const h = r === null ? Math.min(p.h, img.height) : 16;
          const w = Math.min(p.w, img.width);
          ctx.drawImage(img, 0, sy, w, h, p.x, p.y + i * 16, w, h);
        });
      }
      return canvas.toDataURL('image/png').split(',')[1];
    },
    { width, height, parts },
  );
  await writeFile(path.join(OUT, file), Buffer.from(data, 'base64'));
}

for (const d of ['sheets', 'backdrops']) await mkdir(path.join(OUT, d), { recursive: true });

const rowsOf = (n) => Math.ceil(n / CHARS_PER_ROW);
const at = (i) => [i % CHARS_PER_ROW, Math.floor(i / CHARS_PER_ROW)];
await atlas(
  'sheets/chars.png',
  CHARS_PER_ROW * 64,
  rowsOf(CAST.length) * 64,
  await Promise.all(
    CAST.map(async ([, name], i) => ({
      src: await uri(path.join(pack, 'Actor/Character', name, 'SpriteSheet.png')),
      w: 64,
      rows: [0, 1, 2, 3],
      x: at(i)[0] * 64,
      y: at(i)[1] * 64,
    })),
  ),
);
await atlas(
  'sheets/faces.png',
  CHARS_PER_ROW * 38,
  rowsOf(CAST.length) * 38,
  await Promise.all(
    CAST.map(async ([, name], i) => ({
      src: await uri(path.join(pack, 'Actor/Character', name, 'Faceset.png')),
      w: 38,
      h: 38,
      x: at(i)[0] * 38,
      y: at(i)[1] * 38,
    })),
  ),
);
await atlas(
  'sheets/animals.png',
  48,
  ANIMALS.length * 18,
  await Promise.all(
    ANIMALS.map(async ([, name], i) => ({
      src: await uri(path.join(pack, 'Actor/Animal', `${name}.png`)),
      w: 48,
      h: 18,
      x: 0,
      y: i * 18,
    })),
  ),
);
await atlas(
  'sheets/emotes.png',
  EMOTES.length * 16,
  16,
  await Promise.all(
    EMOTES.map(async ([, name], i) => ({
      src: await uri(path.join(pack, 'Ui/Emote', `${name}.png`)),
      w: 16,
      h: 16,
      x: i * 16,
      y: 0,
    })),
  ),
);

/** Re-encoded through a canvas, so no metadata of the source files is carried over. */
async function copy(from, to) {
  const src = await uri(from);
  const [w, h] = await tab.evaluate(async (s) => {
    const img = new Image();
    img.src = s;
    await img.decode();
    return [img.width, img.height];
  }, src);
  await atlas(to, w, h, [{ src, w, h, x: 0, y: 0 }]);
}
for (const [key, name] of Object.entries(TILESETS))
  await copy(path.join(pack, 'Backgrounds/Tilesets', `${name}.png`), `sheets/${key}.png`);
for (const [key, name] of Object.entries(ANIMATED))
  await copy(path.join(pack, 'Backgrounds/Animated', `${name}.png`), `sheets/anim-${key}.png`);
// The meadow's grass is a sour yellow-green in the pack: turn its greens towards spring green, in
// the ground block and in the pond shores that lie on it, leaving dirt and water as they are.
async function springGreen(file, key, rect) {
  const src = await uri(path.join(pack, 'Backgrounds/Tilesets', `${file}.png`));
  const out = await tab.evaluate(
    async ({ src, rect }) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = Object.assign(document.createElement('canvas'), {
        width: img.width,
        height: img.height,
      });
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(...rect);
      const p = d.data;
      for (let i = 0; i < p.length; i += 4) {
        const [r, g, b] = [p[i] / 255, p[i + 1] / 255, p[i + 2] / 255];
        const max = Math.max(r, g, b),
          min = Math.min(r, g, b),
          c = max - min;
        if (!c || !p[i + 3]) continue;
        let h = max === r ? ((g - b) / c) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4;
        h = (h * 60 + 360) % 360;
        if (h < 50 || h > 110) continue;
        const hue = h + 24;
        const chroma = c * 0.9;
        const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
        const m = max - chroma;
        const [nr, ng, nb] =
          hue < 60 ? [chroma, x, 0] : hue < 120 ? [x, chroma, 0] : [0, chroma, x];
        p[i] = Math.round((nr + m) * 255);
        p[i + 1] = Math.round((ng + m) * 255);
        p[i + 2] = Math.round((nb + m) * 255);
      }
      ctx.putImageData(d, rect[0], rect[1]);
      return canvas.toDataURL('image/png');
    },
    { src, rect },
  );
  await writeFile(path.join(OUT, `sheets/${key}.png`), Buffer.from(out.split(',')[1], 'base64'));
}
await springGreen('TilesetFloor', 'floor', [0, 112, 176, 96]);
await springGreen('TilesetWater', 'water', [0, 96, 176, 80]);

// Only the palms of the desert set: two 2×2 trees side by side.
const desert = await uri(path.join(pack, 'Backgrounds/Tilesets/TilesetDesert.png'));
await atlas('sheets/palms.png', 64, 32, [
  { src: desert, sx: 160, sy: 160, w: 64, h: 32, x: 0, y: 0 },
]);

// The red-roofed house again with blue, green and cyan roofs (only its saturated reds change).
const house = await uri(path.join(pack, 'Backgrounds/Tilesets/TilesetHouse.png'));
const roofs = await tab.evaluate(async (src) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 144 });
  const ctx = canvas.getContext('2d');
  [212, 118, 178].forEach((hue, i) => {
    ctx.drawImage(img, 192, 0, 64, 48, 0, i * 48, 64, 48);
    const d = ctx.getImageData(0, i * 48, 64, 48);
    for (let p = 0; p < d.data.length; p += 4) {
      const [r, g, b] = [d.data[p], d.data[p + 1], d.data[p + 2]];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max !== r || max === min || (max - min) / max < 0.4) continue;
      const h = (60 * ((g - b) / (max - min)) + 360) % 360;
      if (h > 24 && h < 335) continue;
      // the same shading around another hue, a little calmer
      const s = ((max - min) / max) * 0.85;
      const v = (max / 255) * 0.95;
      const to = (hue + (((h + 180) % 360) - 180) + 360) % 360;
      const f = (n) => {
        const k = (n + to / 60) % 6;
        return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
      };
      [d.data[p], d.data[p + 1], d.data[p + 2]] = [f(5), f(3), f(1)];
    }
    ctx.putImageData(d, 0, i * 48);
  });
  return canvas.toDataURL('image/png').split(',')[1];
}, house);
await writeFile(path.join(OUT, 'sheets/roofs.png'), Buffer.from(roofs, 'base64'));

const files = await walk(backgrounds);
for (const [key, name] of Object.entries(BACKDROPS)) {
  const file = files.find((f) => path.basename(f) === `${name}.png`);
  if (!file) throw new Error(`background ${name}.png not found`);
  await copy(file, `backdrops/${key}.png`);
}
await browser.close();

let total = 0;
for (const f of await walk(OUT)) {
  if (!f.endsWith('.png')) continue;
  const { size } = await stat(f);
  total += size;
}
console.log(`public/rpg art: ${(total / 1024).toFixed(0)} kB (limit ${BUDGET / 1024} kB)`);
if (total > BUDGET) process.exit(1);
