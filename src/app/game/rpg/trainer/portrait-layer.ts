/**
 * A tiny shape painter for the portraits: fill spans, polygons and discs into a layer, then shade
 * its lower right edge and give it an outline when it is laid onto the picture.
 */
export const PORTRAIT_SIZE = 36;
/** Room above row 0 of the drawing, so tall hats and spikes are not cut off. */
export const HEADROOM = 2;

/** Empty string: nothing painted. */
export type Layer = string[][];
export type Point = readonly [number, number];

const layer = (): Layer => Array.from({ length: PORTRAIT_SIZE }, () => Array<string>(PORTRAIT_SIZE).fill(''));

export function span(l: Layer, y: number, from: number, to: number, key: string): void {
  const row = l[y + HEADROOM];
  if (!row) return;
  for (let x = Math.max(0, from); x <= Math.min(PORTRAIT_SIZE - 1, to); x++) row[x] = key;
}

export const dot = (l: Layer, x: number, y: number, key: string): void => span(l, y, x, x, key);

/** Spans centred on the face, one row each from `y0`, `half` pixels to either side. */
export function column(l: Layer, y0: number, halves: readonly number[], key: string): void {
  halves.forEach((w, i) => span(l, y0 + i, 18 - w, 17 + w, key));
}

/** Rows from `y0` down to `y1` between the same two columns. */
export function box(l: Layer, x0: number, y0: number, x1: number, y1: number, key: string): void {
  for (let y = y0; y <= y1; y++) span(l, y, x0, x1, key);
}

export function poly(l: Layer, points: readonly Point[], key: string): void {
  for (let y = -HEADROOM; y < PORTRAIT_SIZE - HEADROOM; y++) {
    const xs: number[] = [];
    points.forEach(([a, b], i) => {
      const [d, e] = points[(i + 1) % points.length]!;
      if (b <= y + 0.5 !== e <= y + 0.5) xs.push(a + ((y + 0.5 - b) * (d - a)) / (e - b));
    });
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) span(l, y, Math.round(xs[i]!), Math.round(xs[i + 1]!) - 1, key);
  }
}

export function disc(l: Layer, cx: number, cy: number, r: number, key: string): void {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + r * 0.4) dot(l, x, y, key);
    }
  }
}

const DARK: Readonly<Record<string, string>> = { s: 'S', h: 'H', n: 'N', c: 'C', j: 'J', t: 'T', w: 'W', r: 'q', a: 'A' };
const LIGHT: Readonly<Record<string, string>> = { h: 'i', c: 'l', j: 'o' };

/** Darken the lower right edge of every shaded colour and lift a few pixels at the upper left. */
function shaded(l: Layer): Layer {
  const out = l.map((row) => [...row]);
  const open = (x: number, y: number): boolean => !l[y]?.[x];
  l.forEach((row, y) =>
    row.forEach((key, x) => {
      const dark = DARK[key];
      if (!dark) return;
      if (open(x + 1, y) || open(x + 2, y) || open(x, y + 1) || open(x + 1, y + 1) || open(x + 3, y + 1)) out[y]![x] = dark;
      else if (LIGHT[key] && open(x - 2, y - 2) && !open(x - 1, y - 1) && !open(x - 1, y)) out[y]![x] = LIGHT[key];
    }),
  );
  return out;
}

export class Picture {
  private readonly out = Array.from({ length: PORTRAIT_SIZE }, () => Array<string>(PORTRAIT_SIZE).fill('.'));

  /** Paint a layer; `flat` skips the outline, `flat` and `plain` control the finish. */
  add(paint: (l: Layer) => void, { shade = true, outline = true } = {}): void {
    const drawn = layer();
    paint(drawn);
    const l = shade ? shaded(drawn) : drawn;
    const set = (x: number, y: number, key: string): void => {
      this.out[y]![x] = key;
    };
    if (outline) {
      for (let y = 0; y < PORTRAIT_SIZE; y++) {
        for (let x = 0; x < PORTRAIT_SIZE; x++) {
          if (l[y]![x]) continue;
          if (l[y - 1]?.[x] || l[y + 1]?.[x] || l[y]![x - 1] || l[y]![x + 1]) set(x, y, 'k');
        }
      }
    }
    l.forEach((row, y) => row.forEach((key, x) => key && set(x, y, key)));
  }

  grid(): string[] {
    return this.out.map((row) => row.join(''));
  }
}

/** A layer that only paints flat detail: no outline, no shading. */
export const FLAT = { shade: false, outline: false } as const;
