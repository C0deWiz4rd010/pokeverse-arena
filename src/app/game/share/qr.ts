/**
 * QR code encoder (ISO/IEC 18004): byte mode, error correction level M, versions 1–40. Pure.
 * Drawing is up to the caller, who must leave a quiet zone of four modules around the code.
 */

/** Error-correction codewords per block, and blocks, for level M and versions 1..40. */
const EC_PER_BLOCK = [
  10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28,
  28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28,
];
const BLOCKS = [
  1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26,
  28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49,
];
const MAX_VERSION = 40;

export interface QrCode {
  readonly version: number;
  /** Modules per side. */
  readonly size: number;
  readonly mask: number;
  /** `modules[y][x]`, true = dark. */
  readonly modules: readonly (readonly boolean[])[];
}

/* ------------------------------------------------- Reed-Solomon over GF(256) */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 128 ? 0x11d : 0);
}
const times = (a: number, b: number): number => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);

/** The `degree` check codewords of a data block. */
export function reedSolomon(data: readonly number[], degree: number): number[] {
  let generator = [1];
  for (let i = 0; i < degree; i++) {
    const next = [...generator, 0];
    generator.forEach((c, j) => (next[j + 1]! ^= times(c, EXP[i]!)));
    generator = next;
  }
  const rest = new Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift()!;
    rest.push(0);
    for (let i = 0; i < degree; i++) rest[i]! ^= times(generator[i + 1]!, factor);
  }
  return rest;
}

/* ------------------------------------------------------------------ capacity */

/** Data codewords of a version: all modules minus the function patterns and error correction. */
function dataCodewords(version: number): number {
  let modules = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const centres = Math.floor(version / 7) + 2;
    modules -= (25 * centres - 10) * centres - 55;
    if (version >= 7) modules -= 36;
  }
  return Math.floor(modules / 8) - EC_PER_BLOCK[version - 1]! * BLOCKS[version - 1]!;
}

/** The longest text in UTF-8 bytes that a version holds. */
export function byteCapacity(version: number): number {
  return dataCodewords(version) - (version < 10 ? 2 : 3);
}

/* ------------------------------------------------------------------ encoding */

/** Null when the text is longer than version `maxVersion` holds. */
export function encodeQr(text: string, maxVersion = MAX_VERSION): QrCode | null {
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  while (version <= maxVersion && bytes.length > byteCapacity(version)) version++;
  if (version > maxVersion) return null;

  const size = version * 4 + 17;
  const grid = new Grid(size);
  drawFunctionPatterns(grid, version);
  drawData(grid, interleave(dataBytes(bytes, version), version));

  let best = 0;
  let lowest = Infinity;
  for (let mask = 0; mask < MASKS.length; mask++) {
    grid.flip(MASKS[mask]!);
    drawFormat(grid, mask);
    const score = penalty(grid.dark);
    if (score < lowest) [best, lowest] = [mask, score];
    grid.flip(MASKS[mask]!); // back again
  }
  grid.flip(MASKS[best]!);
  drawFormat(grid, best);
  return { version, size, mask: best, modules: grid.dark };
}

/** Mode, length, text, terminator and padding as codewords. */
function dataBytes(bytes: Uint8Array, version: number): number[] {
  const capacity = dataCodewords(version);
  const bits: number[] = [];
  const put = (value: number, width: number): void => {
    for (let i = width - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  put(4, 4); // byte mode
  put(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) put(byte, 8);
  put(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const out: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    out.push(bits.slice(i, i + 8).reduce((value, bit) => (value << 1) | bit, 0));
  }
  for (let pad = 0xec; out.length < capacity; pad ^= 0xec ^ 0x11) out.push(pad);
  return out;
}

/** Split into blocks (the last ones are one codeword longer), add the checks and interleave. */
function interleave(data: readonly number[], version: number): number[] {
  const blocks = BLOCKS[version - 1]!;
  const ec = EC_PER_BLOCK[version - 1]!;
  const short = Math.floor(data.length / blocks);
  const firstLong = blocks - (data.length % blocks);
  const parts: number[][] = [];
  for (let i = 0, at = 0; i < blocks; i++) {
    const length = short + (i >= firstLong ? 1 : 0);
    parts.push(data.slice(at, at + length));
    at += length;
  }
  const checks = parts.map((part) => reedSolomon(part, ec));
  const out: number[] = [];
  for (let i = 0; i <= short; i++) {
    for (const part of parts) if (i < part.length) out.push(part[i]!);
  }
  for (let i = 0; i < ec; i++) for (const check of checks) out.push(check[i]!);
  return out;
}

/* ------------------------------------------------------------------- drawing */

type Mask = (x: number, y: number) => boolean;
const MASKS: readonly Mask[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

class Grid {
  readonly dark: boolean[][];
  /** Function patterns: never masked, never overwritten by data. */
  private readonly fixed: boolean[][];

  constructor(readonly size: number) {
    const empty = () => Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
    this.dark = empty();
    this.fixed = empty();
  }

  fix(x: number, y: number, dark: boolean): void {
    this.dark[y]![x] = dark;
    this.fixed[y]![x] = true;
  }

  isFixed(x: number, y: number): boolean {
    return this.fixed[y]![x]!;
  }

  flip(mask: Mask): void {
    this.dark.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (!this.fixed[y]![x] && mask(x, y)) row[x] = !dark;
      }),
    );
  }
}

function alignmentCentres(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  // Version 32 is the one exception of the standard's table.
  const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const out = [6];
  for (let at = version * 4 + 10; out.length < count; at -= step) out.splice(1, 0, at);
  return out;
}

function drawFunctionPatterns(grid: Grid, version: number): void {
  const { size } = grid;
  for (let i = 0; i < size; i++) {
    grid.fix(6, i, i % 2 === 0);
    grid.fix(i, 6, i % 2 === 0);
  }
  const finders = [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ] as const;
  for (const [cx, cy] of finders) {
    for (let y = Math.max(0, cy - 4); y <= Math.min(size - 1, cy + 4); y++) {
      for (let x = Math.max(0, cx - 4); x <= Math.min(size - 1, cx + 4); x++) {
        const ring = Math.max(Math.abs(x - cx), Math.abs(y - cy));
        grid.fix(x, y, ring !== 2 && ring !== 4);
      }
    }
  }
  const centres = alignmentCentres(version);
  for (const cy of centres) {
    for (const cx of centres) {
      // The three corners belong to the finder patterns.
      if ((cx === 6 && (cy === 6 || cy === size - 7)) || (cx === size - 7 && cy === 6)) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          grid.fix(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }
  drawFormat(grid, 0); // reserves the place
  if (version >= 7) drawVersion(grid, version);
}

/** Level M (bits 00) and the mask with their BCH code, twice. */
function drawFormat(grid: Grid, mask: number): void {
  const { size } = grid;
  let rest = mask;
  for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
  const format = ((mask << 10) | rest) ^ 0x5412;
  const bit = (i: number): boolean => ((format >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) grid.fix(8, i, bit(i));
  grid.fix(8, 7, bit(6));
  grid.fix(8, 8, bit(7));
  grid.fix(7, 8, bit(8));
  for (let i = 9; i < 15; i++) grid.fix(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) grid.fix(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) grid.fix(8, size - 15 + i, bit(i));
  grid.fix(8, size - 8, true);
}

function drawVersion(grid: Grid, version: number): void {
  let rest = version;
  for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
  const bits = (version << 12) | rest;
  for (let i = 0; i < 18; i++) {
    const a = grid.size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    const dark = ((bits >>> i) & 1) === 1;
    grid.fix(a, b, dark);
    grid.fix(b, a, dark);
  }
}

/** Two columns at a time from the right, zigzag, around the function patterns. */
function drawData(grid: Grid, codewords: readonly number[]): void {
  const { size, dark } = grid;
  let index = 0;
  let upwards = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // the vertical timing pattern
    for (let step = 0; step < size; step++) {
      const y = upwards ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (grid.isFixed(x, y) || index >= codewords.length * 8) continue;
        dark[y]![x] = ((codewords[index >>> 3]! >>> (7 - (index & 7))) & 1) === 1;
        index++;
      }
    }
    upwards = !upwards;
  }
}

/** The four penalty rules of the standard: the mask with the lowest score is easiest to scan. */
function penalty(dark: readonly (readonly boolean[])[]): number {
  const size = dark.length;
  let score = 0;
  let count = 0;
  const lines = dark.flatMap((row, i) => [
    row.map((cell) => (cell ? '1' : '0')).join(''),
    dark.map((other) => (other[i] ? '1' : '0')).join(''),
  ]);
  for (const line of lines) {
    for (const run of line.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
    for (let at = line.indexOf('1011101'); at >= 0; at = line.indexOf('1011101', at + 1)) {
      const before = line.slice(Math.max(0, at - 4), at);
      const after = line.slice(at + 7, at + 11);
      if (!before.includes('1') || !after.includes('1')) score += 40;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cell = dark[y]![x];
      if (cell) count++;
      if (x === size - 1 || y === size - 1) continue;
      if (cell === dark[y]![x + 1] && cell === dark[y + 1]![x] && cell === dark[y + 1]![x + 1]) {
        score += 3;
      }
    }
  }
  return score + Math.floor(Math.abs((count * 20) / (size * size) - 10)) * 10;
}

/** One SVG path of the dark modules, for a `viewBox` of `size + 8` (quiet zone included). */
export function qrPath(code: QrCode): string {
  let path = '';
  code.modules.forEach((row, y) => {
    for (let x = 0; x < code.size; x++) {
      if (!row[x]) continue;
      const start = x;
      while (row[x + 1]) x++;
      path += `M${start + 4} ${y + 4}h${x - start + 1}v1h-${x - start + 1}z`;
    }
  });
  return path;
}
