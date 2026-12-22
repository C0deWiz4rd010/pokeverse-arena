import { CAST, PLAYER_LOOKS } from '../cast';
import type { Direction } from '../rpg-types';
import { PRESET_LOOKS, lookFor } from './cast-looks';
import { FIGURE_FRAMES, FIGURE_H, FIGURE_W, composeFigure } from './figure';
import { BEARD, GLASSES, HAIR, HATS_ART, HEAD, PACK, TOPS_ART } from './figure-parts';
import type { Grid } from './grid';
import { EYES, HAIR_STYLES, HATS, MOUTHS, SKINS, TOPS, type TrainerLook } from './look';
import { trainerPalette } from './palette';
import { PORTRAIT_SIZE, composePortrait } from './portrait';

const DIRS: readonly Direction[] = ['down', 'up', 'left', 'right'];

function check(grid: Grid, width: number, height: number, look: TrainerLook): void {
  const palette = trainerPalette(look);
  expect(grid).toHaveLength(height);
  // one expectation per grid: hundreds of looks have some 7,000 pixels each
  const bad = new Set<string>();
  for (const row of grid) {
    if (row.length !== width) bad.add(`width ${row.length}`);
    for (const key of row) if (key !== '.' && !/^#[0-9a-f]{6}$/.test(palette[key] ?? '')) bad.add(`key "${key}"`);
  }
  expect([...bad]).toEqual([]);
}

function checkAll(look: TrainerLook): void {
  const figure = composeFigure(look);
  for (const dir of DIRS) {
    expect(figure[dir]).toHaveLength(FIGURE_FRAMES);
    for (const frame of figure[dir]) check(frame, FIGURE_W, FIGURE_H, look);
  }
  check(composePortrait(look), PORTRAIT_SIZE, PORTRAIT_SIZE, look);
}

describe('trainer parts', () => {
  it('draws every hair style, hat and top from all sides', () => {
    expect(Object.keys(HAIR).sort()).toEqual(HAIR_STYLES.filter((h) => h !== 'none').sort());
    expect(Object.keys(HATS_ART).sort()).toEqual(HATS.filter((h) => h !== 'none').sort());
    expect(Object.keys(TOPS_ART).sort()).toEqual([...TOPS].sort());
    for (const part of [HEAD, PACK, ...Object.values(HAIR), ...Object.values(HATS_ART), ...Object.values(TOPS_ART)]) {
      for (const view of [part.down, part.left, part.up]) {
        expect(view.length).toBeGreaterThan(0);
        for (const row of view) expect(row).toHaveLength(FIGURE_W);
      }
    }
    for (const part of [BEARD, GLASSES]) for (const view of Object.values(part)) for (const row of view) expect(row).toHaveLength(FIGURE_W);
  });

  it('composes any combination', () => {
    const base = lookFor('boy');
    HAIR_STYLES.forEach((hair, i) => {
      HATS.forEach((hat, j) => {
        checkAll({
          ...base,
          hair,
          hat,
          top: TOPS[(i + j) % TOPS.length]!,
          skin: SKINS[(i + j) % SKINS.length]!,
          eyes: EYES[i % EYES.length]!,
          mouth: MOUTHS[j % MOUTHS.length]!,
          beard: (i + j) % 2 === 0,
          glasses: (i + j) % 3 === 0,
          shorts: i % 2 === 0,
          pack: j % 2 === 0 ? '#f0c04a' : null,
        });
      });
    });
  });

  it('keeps the eyes open under every hat and the back of the head faceless', () => {
    for (const hat of HATS) {
      for (const hair of HAIR_STYLES) {
        const figure = composeFigure({ ...lookFor('boy'), hat, hair, beard: false, glasses: false });
        // the head's eyes: two pixels high, in columns 5 and 10
        const front = figure.down[0]!;
        for (const x of [5, 10]) expect([front[9]![x], front[10]![x]], `${hair} under ${hat}`).toEqual(['k', 'k']);
      }
    }
    const plain = { ...lookFor('boy'), beard: false, glasses: false };
    expect(composeFigure({ ...plain, beard: true, glasses: true }).up).toEqual(composeFigure(plain).up);
  });

  it('keeps a beard apart from every skin', () => {
    for (const skin of SKINS) {
      for (const hairColor of SKINS) expect(trainerPalette({ ...lookFor('boy'), skin, hairColor })['n']).not.toBe(skin);
    }
  });
});

describe('trainer cast', () => {
  it('gives every member and preset a valid look of their own', () => {
    for (const key of CAST) checkAll(lookFor(key));
    expect(new Set(CAST.map((key) => JSON.stringify(composeFigure(lookFor(key)).down[0]) + lookFor(key).topColor + lookFor(key).hairColor)).size).toBe(CAST.length);
    for (const key of PLAYER_LOOKS) expect(lookFor(key)).toBe(PRESET_LOOKS[key]);
    expect(lookFor('nobody')).toBe(PRESET_LOOKS.boy);
  });
});
