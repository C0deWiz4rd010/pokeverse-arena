import { outdoorGrade } from './grade';

const channels = (c: number): [number, number, number] => [c >> 16, (c >> 8) & 255, c & 255];

describe('overworld light', () => {
  it('leaves the day alone', () => {
    expect(outdoorGrade(12)).toEqual({ color: 0xffffff, fire: 0 });
  });

  it('is clearly blue at night', () => {
    for (const hour of [23, 0, 3]) {
      const [r, , b] = channels(outdoorGrade(hour).color);
      expect(b).toBeGreaterThan(r * 1.8);
      expect(outdoorGrade(hour).fire).toBe(1);
    }
  });

  it('is warm at dusk and glides without steps', () => {
    const [r, g, b] = channels(outdoorGrade(18.5).color);
    expect(r > g && g > b).toBe(true);
    for (let h = 0; h < 24; h += 0.1) {
      const a = channels(outdoorGrade(h).color), z = channels(outdoorGrade(h + 0.1).color);
      a.forEach((v, i) => expect(Math.abs(v - z[i]!)).toBeLessThan(30));
    }
  });
});
