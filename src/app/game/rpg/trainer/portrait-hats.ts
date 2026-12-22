/** Hats of the portraits, painted over the hair. */
import type { Hat } from './look';
import { FLAT, box, column, disc, dot, poly, span, type Picture } from './portrait-layer';

export interface HatArt {
  /** Hair above this row is cleared, so it does not poke through. */
  readonly crop: number;
  readonly paint: (p: Picture) => void;
}

export const PORTRAIT_HATS: Readonly<Record<Exclude<Hat, 'none'>, HatArt>> = {
  cap: {
    crop: 9,
    paint: (p) => {
      p.add((l) => poly(l, [[6, 11], [7, 5], [12, 0], [24, 0], [29, 5], [30, 11]], 'c'));
      p.add((l) => {
        poly(l, [[13, 9], [14, 3], [18, 1], [22, 3], [23, 9]], 'w');
        column(l, 5, [1, 2, 2, 1], 'a');
        column(l, 6, [1, 1], 'w');
      }, FLAT);
      p.add((l) => {
        poly(l, [[5, 13], [7, 10], [29, 10], [31, 13], [27, 12], [9, 12]], 'd');
        span(l, 10, 8, 27, 'd');
        span(l, 11, 6, 29, 'd');
        span(l, 12, 5, 30, 'd');
      }, { shade: false });
    },
  },
  sunhat: {
    crop: 9,
    paint: (p) => {
      p.add((l) => poly(l, [[8, 9], [10, 2], [14, 0], [22, 0], [26, 2], [28, 9]], 'c'));
      p.add((l) => box(l, 8, 7, 27, 8, 'a'), FLAT);
      p.add((l) => {
        span(l, 9, 4, 31, 'c');
        span(l, 10, 1, 34, 'c');
        span(l, 11, 0, 35, 'C');
      }, { shade: false });
    },
  },
  beanie: {
    crop: 9,
    paint: (p) => {
      p.add((l) => poly(l, [[7, 10], [8, 4], [13, 1], [23, 1], [28, 4], [29, 10]], 'c'));
      p.add((l) => {
        box(l, 6, 8, 29, 10, 'w');
        for (let x = 8; x < 29; x += 3) dot(l, x, 9, 'W');
      }, { shade: false });
      p.add((l) => disc(l, 17.5, 1.5, 2.5, 'a'));
    },
  },
  nurse: {
    crop: 0,
    paint: (p) => {
      p.add((l) => poly(l, [[9, 8], [8, 2], [12, 0], [24, 0], [28, 2], [27, 8]], 'w'));
      p.add((l) => column(l, 2, [1, 3, 3, 1], 'a'), FLAT);
    },
  },
  headband: {
    crop: 0,
    paint: (p) => {
      p.add((l) => {
        span(l, 8, 8, 27, 'c');
        box(l, 6, 9, 29, 10, 'c');
        disc(l, 30, 11, 1.5, 'c');
        poly(l, [[30, 12], [34, 17], [31, 18], [29, 13]], 'c');
      });
    },
  },
  helmet: {
    crop: 10,
    paint: (p) => {
      p.add((l) => poly(l, [[6, 11], [7, 5], [12, 0], [24, 0], [29, 5], [30, 11]], 'c'));
      p.add((l) => box(l, 4, 10, 31, 11, 'd'), { shade: false });
      p.add((l) => disc(l, 17.5, 5, 3.5, 'w'));
      p.add((l) => {
        disc(l, 17.5, 5, 2, 'y');
        dot(l, 16, 4, 'w');
      }, FLAT);
    },
  },
  crown: {
    crop: 0,
    paint: (p) => {
      p.add((l) => poly(l, [[10, 9], [9, 0], [14, 4], [18, -1], [22, 4], [27, 0], [26, 9]], 'c'));
      p.add((l) => {
        span(l, 7, 11, 24, 'C');
        box(l, 17, 4, 18, 6, 'a');
        dot(l, 12, 6, 'w');
        dot(l, 23, 6, 'w');
      }, FLAT);
    },
  },
  hood: {
    crop: 7,
    paint: (p) => {
      p.add((l) => {
        poly(l, [[4, 31], [3, 16], [6, 6], [13, 1], [23, 1], [30, 6], [33, 16], [32, 31]], 'c');
        // the opening for the face
        const hole = [[10, 27], [8, 18], [9, 11], [14, 8], [22, 8], [27, 11], [28, 18], [26, 27]] as const;
        poly(l, hole, '');
      });
    },
  },
  goggles: {
    crop: 0,
    paint: (p) => {
      p.add((l) => box(l, 6, 8, 29, 9, 'c'), { shade: false });
      p.add((l) => {
        disc(l, 13, 8, 3.2, 'g');
        disc(l, 23, 8, 3.2, 'g');
        span(l, 8, 16, 20, 'g');
      }, { shade: false });
      p.add((l) => {
        disc(l, 13, 8, 2, 'a');
        disc(l, 23, 8, 2, 'a');
        for (const x of [12, 22]) {
          dot(l, x, 7, 'w');
          dot(l, x + 1, 7, 'w');
        }
      }, FLAT);
    },
  },
};
