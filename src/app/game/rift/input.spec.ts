import {
  BUFFER_TICKS,
  DODGE,
  clearPress,
  decodeInput,
  encodeInput,
  isWaiting,
  readInput,
} from './input';
import { HEAD } from './layout';

const press = (attacks: number, dodge = false) =>
  encodeInput({ angle: 0, moving: false, dodge, attacks });

describe('input encoding', () => {
  it('puts every part where the contract says', () => {
    expect(encodeInput({ angle: 0xab, moving: false, dodge: false, attacks: 0 })).toBe(0xab);
    expect(encodeInput({ angle: 0, moving: true, dodge: false, attacks: 0 })).toBe(1 << 8);
    expect(press(0, true)).toBe(1 << 9);
    expect(press(0b0001)).toBe(1 << 10);
    expect(press(0b1000)).toBe(1 << 13);
  });

  it('gives back what went in, and never touches the reserved bits', () => {
    for (let i = 0; i < 1 << 14; i++) expect(encodeInput(decodeInput(i))).toBe(i);
    expect(encodeInput({ angle: 256 + 3, moving: true, dodge: true, attacks: 0xff })).toBe(
      0x3f00 | 3,
    );
  });
});

describe('remembered presses', () => {
  let h: Int32Array;
  beforeEach(() => (h = new Int32Array(HEAD.length)));

  it('counts in its own tick and the 8 after it', () => {
    readInput(h, press(0, true));
    for (let t = 0; t < BUFFER_TICKS; t++) {
      expect(isWaiting(h, DODGE)).toBe(true);
      readInput(h, 0);
    }
    expect(isWaiting(h, DODGE)).toBe(true);
    readInput(h, 0);
    expect(isWaiting(h, DODGE)).toBe(false);
  });

  it('is one press however long the button is held', () => {
    readInput(h, press(0b0010));
    clearPress(h, 2);
    readInput(h, press(0b0010));
    expect(isWaiting(h, 2)).toBe(false);
    readInput(h, 0);
    readInput(h, press(0b0010));
    expect(isWaiting(h, 2)).toBe(true);
  });

  it('lets no button prolong or drop the press of another', () => {
    readInput(h, press(0b1000));
    for (let t = 0; t < BUFFER_TICKS; t++) readInput(h, t % 2 ? press(0b0001) : press(0, true));
    expect([0, 1, 2, 3, 4].map((b) => isWaiting(h, b))).toEqual([true, true, false, false, true]);
    clearPress(h, 1);
    expect([0, 1, 4].map((b) => isWaiting(h, b))).toEqual([true, false, true]);
    readInput(h, 0);
    expect([0, 1, 4].map((b) => isWaiting(h, b))).toEqual([true, false, false]);
  });

  it('ignores the reserved bits', () => {
    readInput(h, 0xc000);
    expect([...h].every((v) => v === 0)).toBe(true);
  });
});
