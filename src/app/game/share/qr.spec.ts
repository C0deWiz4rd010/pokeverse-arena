import { describe, expect, it } from 'vitest';
import { byteCapacity, encodeQr, qrPath, reedSolomon } from './qr';

const LINK = 'https://c0dewiz4rd010.github.io/pokeverse-arena/#/team/';

/** FNV-1a over the modules, row by row. */
function hash(text: string): string {
  const code = encodeQr(text)!;
  let h = 0x811c9dc5;
  for (const cell of code.modules.flat()) h = Math.imul(h ^ (cell ? 49 : 48), 0x01000193);
  return `${code.version}/${code.mask}/${(h >>> 0).toString(16)}`;
}

describe('QR code', () => {
  it('computes the published Reed-Solomon example (HELLO WORLD, 1-M)', () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(reedSolomon(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it('has the capacities of the standard', () => {
    expect([1, 10, 20, 27, 40].map(byteCapacity)).toEqual([14, 213, 666, 1125, 2331]);
  });

  it('takes the smallest version and gives up when the text is too long', () => {
    expect(encodeQr('x'.repeat(14))?.version).toBe(1);
    expect(encodeQr('x'.repeat(15))?.version).toBe(2);
    expect(encodeQr('ü'.repeat(8))?.version).toBe(2);
    expect(encodeQr('x'.repeat(2331))?.size).toBe(177);
    expect(encodeQr('x'.repeat(2332))).toBeNull();
    expect(encodeQr('x'.repeat(666), 20)?.version).toBe(20);
    expect(encodeQr('x'.repeat(667), 20)).toBeNull();
  });

  // These very codes were read by two foreign decoders (jsQR and ZBar) when they were frozen.
  it('still draws the codes that were checked with real decoders', () => {
    expect(['A', LINK, 'ümlaut 龍 🔥', LINK + 'Az9-_'.repeat(100)].map(hash)).toEqual([
      '1/4/3e31c21f',
      '4/2/9f6330aa',
      '2/0/f1d57af3',
      '18/1/88b3e88c',
    ]);
  });

  it('draws every dark module once in the path, inside the quiet zone', () => {
    const code = encodeQr(LINK)!;
    const drawn = [...qrPath(code).matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)].flatMap(([, x, y, n]) =>
      Array.from({ length: Number(n) }, (_, i) => `${Number(x) + i - 4},${Number(y) - 4}`),
    );
    const dark = code.modules.flatMap((row, y) => row.flatMap((d, x) => (d ? [`${x},${y}`] : [])));
    expect(drawn.sort()).toEqual(dark.sort());
  });
});
