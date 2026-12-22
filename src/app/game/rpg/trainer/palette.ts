import type { TrainerLook } from './look';

type Rgb = readonly [number, number, number];

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
const hex = (c: Rgb): string => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/** Darken towards a cool (or given) tone, so shadows are not just grey. */
export function shade(colour: string, keep: number, towards: Rgb = [30, 20, 60]): string {
  return hex(rgb(colour).map((v, i) => v * keep + towards[i]! * (1 - keep)) as unknown as Rgb);
}

export function lighten(colour: string, amount: number): string {
  return hex(rgb(colour).map((v) => v + (255 - v) * amount) as unknown as Rgb);
}

const luma = (colour: string): number => {
  const [r, g, b] = rgb(colour);
  return 0.3 * r + 0.59 * g + 0.11 * b;
};

/** A beard in the hair's colour, pushed away from the skin's brightness so it never vanishes. */
function beardColour(hair: string, skin: string): string {
  if (Math.abs(luma(hair) - luma(skin)) >= 45) return hair;
  return luma(skin) > 105 ? shade(hair, 0.55) : lighten(hair, 0.3);
}

/** Palette key → colour for one look; `figure.ts` and `portrait.ts` share it. */
export function trainerPalette(look: TrainerLook): Readonly<Record<string, string>> {
  const { skin, hairColor: hair, hatColor: hat, topColor: top, shirtColor: shirt } = look;
  const { legColor: legs, shoeColor: shoes, accent } = look;
  const pack = look.pack ?? '#8a7250';
  const beard = beardColour(hair, skin);
  return {
    k: '#231c2e',
    s: skin,
    S: shade(skin, 0.8, [150, 60, 60]),
    m: shade(skin, 0.86, [250, 70, 80]),
    M: shade(skin, 0.5, [90, 20, 30]),
    h: hair,
    H: shade(hair, 0.7),
    i: lighten(hair, 0.35),
    n: beard,
    N: shade(beard, 0.7),
    c: hat,
    C: shade(hat, 0.75),
    d: shade(hat, 0.6),
    l: lighten(hat, 0.35),
    a: accent,
    A: shade(accent, 0.72),
    j: top,
    J: shade(top, 0.72),
    o: lighten(top, 0.25),
    t: shirt,
    T: shade(shirt, 0.8),
    p: legs,
    P: shade(legs, 0.72),
    b: shoes,
    B: shade(shoes, 0.7),
    r: pack,
    q: shade(pack, 0.7),
    w: '#fbfaf4',
    W: '#d3cfe0',
    y: '#ffe56b',
    g: '#2c3350',
    G: '#7486c4',
    u: shade(skin, 0.76, rgb(hair)),
    e: look.eyeColor,
  };
}
