/**
 * The light over the overworld by clock hour, as a multiply colour: clear by day, warm at dusk, a
 * deep blue at night. Both renderers use it; `fire` says how much windows and lanterns show.
 */
const KEYS: readonly (readonly [hour: number, color: number, fire: number])[] = [
  [0, 0x4a5a9c, 1],
  [5, 0x4a5a9c, 1],
  [6.5, 0xc0a8cc, 0.4], // dawn
  [8, 0xeaf0ff, 0.05],
  [10, 0xffffff, 0],
  [15.5, 0xffffff, 0],
  [17, 0xffe2b4, 0.15], // golden hour
  [18.5, 0xf0a470, 0.5], // dusk
  [20.5, 0x4a5a9c, 1],
  [24, 0x4a5a9c, 1],
];

export function outdoorGrade(hour: number): { color: number; fire: number } {
  let i = 1;
  while (i < KEYS.length - 1 && KEYS[i]![0] < hour) i++;
  const [h0, c0, f0] = KEYS[i - 1]!;
  const [h1, c1, f1] = KEYS[i]!;
  const k = Math.min(1, Math.max(0, (hour - h0) / (h1 - h0)));
  return { color: mixColor(c0, c1, k), fire: f0 + (f1 - f0) * k };
}

/** `a` faded towards `b` by `k` (0 to 1), channel by channel. */
export function mixColor(a: number, b: number, k: number): number {
  const ch = (shift: number): number => Math.round(((a >> shift) & 255) * (1 - k) + ((b >> shift) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
