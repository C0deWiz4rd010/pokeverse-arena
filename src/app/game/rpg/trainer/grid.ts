/**
 * The pictures of the trainers: rows of characters, one per pixel, `.` transparent, every other
 * character a key of `trainerPalette`.
 */
export type Grid = readonly string[];

/** Parse an ASCII picture; every row must be `width` wide. Blank lines are ignored. */
export function art(text: string, width = 16): Grid {
  const rows = text
    .split('\n')
    .map((r) => r.trim())
    .filter(Boolean);
  const bad = rows.find((r) => r.length !== width);
  if (bad !== undefined) throw new Error(`row ${bad} is not ${width} wide`);
  return rows;
}

/** An empty, writable canvas of characters. */
export function blank(width: number, height: number): string[][] {
  return Array.from({ length: height }, () => Array<string>(width).fill('.'));
}

/** Draw `grid` onto `target` with its top row at `top`; transparent pixels keep what is there. */
export function stamp(target: string[][], grid: Grid, top: number): void {
  grid.forEach((row, i) => {
    const line = target[top + i];
    if (!line) return;
    for (let x = 0; x < row.length; x++) if (row[x] !== '.') line[x] = row[x]!;
  });
}

export const mirror = (grid: Grid): Grid => grid.map((row) => [...row].reverse().join(''));

/** Replace palette keys, e.g. trouser cloth with skin. */
export const recolour = (grid: Grid, map: Readonly<Record<string, string>>, from = 0): Grid =>
  grid.map((row, i) => (i < from ? row : [...row].map((c) => map[c] ?? c).join('')));
