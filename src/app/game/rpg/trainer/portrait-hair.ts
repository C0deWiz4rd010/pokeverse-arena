/** Hair of the portraits: what hangs behind the head, and what lies over the forehead. */
import type { HairStyle } from './look';
import { box, disc, poly, span, type Layer } from './portrait-layer';

export interface HairArt {
  readonly back?: (l: Layer) => void;
  readonly front?: (l: Layer) => void;
  /** Shaved hair: painted flat onto the skin, without an outline. */
  readonly stubble?: (l: Layer) => void;
  /** Covers the ears. */
  readonly ears?: false;
}

/** The fringe shared by the styles that fall to the sides. */
const parted = (l: Layer): void =>
  poly(l, [[6, 20], [5, 12], [8, 5], [15, 1], [22, 1], [28, 5], [31, 12], [30, 20], [28, 19], [27, 12], [24, 11], [19, 9], [14, 12], [11, 11], [9, 13], [8, 19]], 'h');

export const PORTRAIT_HAIR: Readonly<Record<HairStyle, HairArt>> = {
  none: {},
  short: {
    front: (l) =>
      poly(l, [[7, 17], [6, 10], [9, 4], [15, 1], [22, 1], [27, 4], [30, 10], [29, 17], [27, 15], [26, 11], [23, 13], [21, 10], [17, 13], [14, 10], [11, 13], [10, 11], [9, 15]], 'h'),
  },
  spiky: {
    front: (l) =>
      poly(l, [[7, 17], [4, 13], [6, 11], [2, 7], [7, 7], [6, 1], [12, 3], [15, -2], [19, 2], [24, -2], [25, 3], [31, 1], [30, 7], [34, 8], [30, 11], [32, 14], [29, 17], [27, 12], [24, 14], [22, 10], [18, 14], [15, 10], [12, 14], [10, 11]], 'h'),
  },
  long: {
    back: (l) => poly(l, [[7, 12], [10, 5], [18, 2], [26, 5], [29, 12], [30, 24], [31, 31], [25, 33], [11, 33], [5, 31], [6, 24]], 'h'),
    front: parted,
    ears: false,
  },
  bun: {
    back: (l) => poly(l, [[13, 3], [18, -1], [23, 3], [24, 6], [18, 9], [12, 6]], 'h'),
    front: parted,
  },
  twin: {
    back: (l) => {
      poly(l, [[7, 13], [3, 15], [1, 21], [2, 28], [5, 31], [8, 26], [9, 18]], 'h');
      poly(l, [[29, 13], [33, 15], [35, 21], [34, 28], [31, 31], [28, 26], [27, 18]], 'h');
    },
    front: parted,
    ears: false,
  },
  bob: {
    back: (l) => poly(l, [[6, 12], [10, 4], [18, 2], [26, 4], [30, 12], [33, 25], [30, 28], [6, 28], [3, 25]], 'h'),
    front: (l) =>
      poly(l, [[6, 24], [5, 12], [8, 5], [15, 1], [22, 1], [28, 5], [31, 12], [31, 24], [27, 26], [27, 13], [23, 12], [9, 13], [9, 26], [5, 26]], 'h'),
    ears: false,
  },
  curly: {
    back: (l) => {
      for (const [x, y, r] of [[9, 9, 5], [18, 5, 6], [27, 9, 5], [6, 16, 4], [30, 16, 4], [7, 22, 3.5], [29, 22, 3.5]] as const) disc(l, x, y, r, 'h');
    },
    front: (l) => {
      for (const [x, y, r] of [[10, 9, 3.5], [15, 6, 4], [21, 6, 4], [26, 9, 3.5], [7, 13, 2.5], [29, 13, 2.5], [18, 9, 3], [13, 10, 2.5], [23, 10, 2.5]] as const) disc(l, x, y, r, 'h');
    },
    ears: false,
  },
  ponytail: {
    back: (l) => {
      poly(l, [[26, 6], [31, 7], [35, 14], [34, 24], [31, 30], [29, 24], [30, 17], [25, 11]], 'h');
      box(l, 28, 8, 30, 10, 'a');
    },
    front: (l) =>
      poly(l, [[7, 17], [6, 10], [9, 4], [15, 1], [22, 1], [27, 4], [30, 10], [29, 17], [27, 14], [24, 10], [18, 9], [13, 11], [10, 13], [9, 16]], 'h'),
  },
  mohawk: {
    stubble: (l) => {
      for (let y = 7; y <= 12; y++) {
        span(l, y, y > 7 ? 8 : 9, 11, 'u');
        span(l, y, 24, y > 7 ? 27 : 26, 'u');
      }
    },
    front: (l) => {
      poly(l, [[15, 12], [13, 5], [14, 2], [12, 0], [17, 1], [18, -2], [21, 1], [24, 0], [22, 4], [23, 6], [21, 12]], 'h');
    },
  },
};
