import {
  ROOM_MAX,
  TILE,
  TRIG_ONE,
  TURN,
  along,
  cos256,
  headingOf,
  idiv,
  isqrt,
  sin256,
} from './fixed';

const radians = (angle: number) => (angle * 2 * Math.PI) / TURN;
const INT32_MAX = 2 ** 31 - 1;
const LONGEST = ROOM_MAX * TILE;

describe('sine and cosine', () => {
  it('are the rounded real ones for every angle, also beyond a full turn', () => {
    for (let a = -TURN; a < 2 * TURN; a++) {
      expect(sin256(a), `sin ${a}`).toBeCloseTo(Math.round(Math.sin(radians(a)) * TRIG_ONE), 9);
      expect(cos256(a), `cos ${a}`).toBeCloseTo(Math.round(Math.cos(radians(a)) * TRIG_ONE), 9);
    }
  });

  it('are exactly mirrored', () => {
    for (let a = 0; a < TURN; a++) {
      expect(cos256(TURN / 2 - a) + cos256(a)).toBe(0);
      expect(sin256(TURN / 2 - a)).toBe(sin256(a));
      expect(sin256(-a) + sin256(a)).toBe(0);
    }
  });
});

describe('headingOf', () => {
  /** Steps between a heading and the real angle, the short way round. */
  const off = (dx: number, dy: number) => {
    const real = (Math.atan2(dy, dx) * TURN) / (2 * Math.PI);
    const d = (((headingOf(dx, dy) - real) % TURN) + TURN) % TURN;
    return Math.min(d, TURN - d);
  };

  it('is the rounded real arctangent wherever the table has an entry', () => {
    for (let i = 0; i <= 64; i++) {
      expect(headingOf(64, i)).toBe(Math.round((Math.atan(i / 64) * TURN) / (2 * Math.PI)));
    }
  });

  it('is less than one step off in every direction and at every distance', () => {
    let worst = 0;
    for (const size of [1, 7, 300, 5000, LONGEST]) {
      for (let i = -50; i <= 50; i++) {
        const side = Math.round((size * i) / 50);
        for (const [dx, dy] of [
          [size, side],
          [-size, side],
          [side, size],
          [side, -size],
        ] as const) {
          worst = Math.max(worst, off(dx, dy));
        }
      }
    }
    expect(worst).toBeLessThan(1);
  });

  it('gives back the angle of a long vector', () => {
    for (let a = 0; a < TURN; a++) expect(off(cos256(a), sin256(a))).toBeLessThan(1);
  });

  it('is exactly mirrored', () => {
    for (let dx = 1; dx < 900; dx += 13) {
      for (let dy = 1; dy < 900; dy += 17) {
        const a = headingOf(dx, dy);
        expect(headingOf(-dx, dy)).toBe((TURN / 2 - a) & 255);
        expect(headingOf(dx, -dy)).toBe(-a & 255);
      }
    }
  });

  it('is 0 without a direction', () => {
    expect(headingOf(0, 0)).toBe(0);
  });
});

describe('whole arithmetic', () => {
  it('divides towards zero and never gives -0', () => {
    expect([idiv(7, 2), idiv(-7, 2), idiv(7, -2)]).toEqual([3, -3, -3]);
    expect(Object.is(idiv(-1, 2), 0)).toBe(true);
    expect(idiv(-INT32_MAX, 1)).toBe(-INT32_MAX);
  });

  it('is as fast to the left as to the right', () => {
    for (let a = 0; a < TURN; a++) {
      expect(along(205, cos256(a)) + along(205, cos256(TURN / 2 - a))).toBe(0);
      expect(Math.abs(along(205, cos256(a)) - 205 * Math.cos(radians(a)))).toBeLessThan(1.02);
    }
  });

  it('finds the root of small numbers, squares and their neighbours', () => {
    const check = (n: number) => {
      const root = isqrt(n);
      expect(Number.isInteger(root) && root * root <= n && (root + 1) ** 2 > n, `${n}`).toBe(true);
    };
    for (let n = 0; n < 5000; n++) check(n);
    for (let root = 71; root <= 46340; root += 101)
      for (const d of [-1, 0, 1]) check(root ** 2 + d);
    check(INT32_MAX);
    expect(isqrt(-5)).toBe(0);
  });
});
