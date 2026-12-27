import { BLOB, E, N, NE, NW, S, SE, SW, W, blobMask, tileHash } from './atlas';
import { charFrameRect } from './char-atlas';

describe('blob autotiling', () => {
  it('counts a corner only when both edges beside it are there', () => {
    expect(blobMask((dx, dy) => dx === 1 && dy === -1)).toBe(0);
    expect(blobMask((dx, dy) => (dx === 0 && dy === -1) || (dx === 1 && dy <= 0))).toBe(N | E | NE);
    expect(blobMask(() => true)).toBe(N | E | S | W | NE | SE | SW | NW);
  });

  it('has a tile for every possible neighbourhood', () => {
    for (let bits = 0; bits < 256; bits++) {
      const mask = blobMask((dx, dy) => {
        const dirs = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
        return !!(bits & (1 << dirs.findIndex(([x, y]) => x === dx && y === dy)));
      });
      expect(BLOB[mask], `mask ${mask}`).toBeDefined();
    }
    expect(Object.keys(BLOB)).toHaveLength(47);
  });

  it('keeps hashes and frames stable', () => {
    expect(tileHash(3, 4)).toBe(tileHash(3, 4));
    expect(charFrameRect('down', 0)).toEqual({ x: 0, y: 0, w: 16, h: 24 });
    expect(charFrameRect('right', 3)).toEqual({ x: 48, y: 72, w: 16, h: 24 });
    expect(charFrameRect('up', 4)).toEqual(charFrameRect('up', 0));
  });
});
