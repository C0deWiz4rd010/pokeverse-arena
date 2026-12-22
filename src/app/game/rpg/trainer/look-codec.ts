/**
 * Looks as data that comes and goes: what a stored look may contain, the colours the editor offers
 * and a "surprise me" that still looks like somebody.
 */
import { EYES, HAIR_STYLES, HATS, MOUTHS, SKINS, TOPS, type Hex, type TrainerLook } from './look';

export interface Swatch {
  readonly hex: Hex;
  /** English source string; the editor translates it. */
  readonly name: string;
}

/** In the order of {@link SKINS}. */
export const SKIN_SWATCHES: readonly Swatch[] = [
  'Porcelain',
  'Light',
  'Warm',
  'Tan',
  'Brown',
  'Deep brown',
].map((name, i) => ({ hex: SKINS[i]!, name }));

export const HAIR_COLORS: readonly Swatch[] = [
  { hex: '#221c2a', name: 'Black' },
  { hex: '#5a3626', name: 'Dark brown' },
  { hex: '#8a5a32', name: 'Chestnut' },
  { hex: '#c98a3a', name: 'Ginger' },
  { hex: '#e8c45a', name: 'Blond' },
  { hex: '#c0492f', name: 'Red' },
  { hex: '#e8e4f0', name: 'White' },
  { hex: '#3b4f9e', name: 'Blue' },
  { hex: '#e86f9a', name: 'Pink' },
  { hex: '#3f8f6a', name: 'Green' },
];

export const CLOTHES_COLORS: readonly Swatch[] = [
  { hex: '#d8403a', name: 'Red' },
  { hex: '#e8823a', name: 'Orange' },
  { hex: '#f0b838', name: 'Yellow' },
  { hex: '#6aa84a', name: 'Green' },
  { hex: '#3f9a6a', name: 'Emerald' },
  { hex: '#4fb0d8', name: 'Sky blue' },
  { hex: '#3b66b8', name: 'Blue' },
  { hex: '#5a4a9e', name: 'Purple' },
  { hex: '#c84f8a', name: 'Berry' },
  { hex: '#8a5a32', name: 'Brown' },
  { hex: '#2c2a3e', name: 'Anthracite' },
  { hex: '#f4f0e8', name: 'Cream' },
];

export const EYE_COLORS: readonly Swatch[] = [
  { hex: '#4a7fd8', name: 'Blue' },
  { hex: '#3f8f5a', name: 'Green' },
  { hex: '#7a4a28', name: 'Brown' },
  { hex: '#2a2430', name: 'Black' },
  { hex: '#8a5ac0', name: 'Violet' },
];

const COLOR = /^#[0-9a-f]{6}$/i;

const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === 'string' && (list as readonly string[]).includes(v);

const isColor = (v: unknown): v is string => typeof v === 'string' && COLOR.test(v);

/**
 * A look from storage or a backup file: every field checked, anything else dropped. A look with one
 * bad field is no look at all, and the caller falls back to the preset.
 */
export function sanitizeLook(raw: unknown): TrainerLook | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const color = (k: string): Hex | null => {
    const v = Object.hasOwn(o, k) ? o[k] : undefined;
    return isColor(v) ? (v.toLowerCase() as Hex) : null;
  };
  const skin = color('skin');
  const hairColor = color('hairColor');
  const hatColor = color('hatColor');
  const topColor = color('topColor');
  const shirtColor = color('shirtColor');
  const legColor = color('legColor');
  const shoeColor = color('shoeColor');
  const accent = color('accent');
  const eyeColor = color('eyeColor');
  const pack = o['pack'] === null ? null : color('pack');
  const { hair, hat, top, eyes, mouth, beard, glasses, shorts } = o;
  if (!skin || !hairColor || !hatColor || !topColor || !shirtColor || !legColor || !shoeColor) return null;
  if (!accent || !eyeColor || (o['pack'] !== null && !pack)) return null;
  if (!oneOf(HAIR_STYLES, hair) || !oneOf(HATS, hat) || !oneOf(TOPS, top)) return null;
  if (!oneOf(EYES, eyes) || !oneOf(MOUTHS, mouth)) return null;
  if (typeof beard !== 'boolean' || typeof glasses !== 'boolean') return null;
  if (shorts !== undefined && typeof shorts !== 'boolean') return null;
  return {
    skin,
    hair,
    hairColor,
    hat,
    hatColor,
    top,
    topColor,
    shirtColor,
    legColor,
    shoeColor,
    accent,
    pack,
    eyeColor,
    eyes,
    mouth,
    beard,
    glasses,
    ...(shorts ? { shorts: true } : {}),
  };
}

/** Whether two looks draw the same trainer. */
export function sameLook(a: TrainerLook, b: TrainerLook): boolean {
  const keys = Object.keys({ ...a, ...b }) as (keyof TrainerLook)[];
  // an optional field left out means the same as `false`
  return keys.every((k) => (a[k] ?? false) === (b[k] ?? false));
}

/* ---------------------------------------------------------------- surprise */

/** The part of SeededRng the dice need. */
export interface Dice {
  next(): number;
}

/**
 * A random trainer that still hangs together: one main colour for jacket, hat and backpack, quiet
 * trousers and shoes, and the unusual things (vivid hair, beard, glasses) now and then.
 */
export function randomLook(rng: Dice): TrainerLook {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rng.next() * list.length)]!;
  const chance = (p: number): boolean => rng.next() < p;
  const clothes = CLOTHES_COLORS.map((s) => s.hex);
  const natural = HAIR_COLORS.slice(0, 7).map((s) => s.hex);
  const vivid = HAIR_COLORS.slice(7).map((s) => s.hex);
  const main = pick(clothes);
  const light: Hex = '#f4f0e8';
  const dark: Hex = '#2c2a3e';
  const accent = pick(clothes.filter((c) => c !== main));
  const hair = pick(HAIR_STYLES.filter((h) => h !== 'none' || chance(0.3)));
  const hat = chance(0.5) ? 'none' : pick(HATS.filter((h) => !['none', 'nurse', 'crown', 'helmet'].includes(h)));
  return {
    skin: pick(SKINS),
    hair,
    hairColor: chance(0.8) ? pick(natural) : pick(vivid),
    hat,
    hatColor: chance(0.7) ? main : accent,
    top: pick(TOPS.filter((t) => t !== 'swim')),
    topColor: main,
    shirtColor: main === light ? dark : chance(0.6) ? light : dark,
    legColor: pick(['#2c2a3e', '#3b66b8', '#8a5a32', '#5a4a9e'] as const),
    shoeColor: pick(['#2c2a3e', '#8a5a32', '#d8403a'] as const),
    accent,
    pack: chance(0.65) ? pick([main, accent, '#8a5a32'] as const) : null,
    eyeColor: pick(EYE_COLORS).hex,
    eyes: chance(0.6) ? 'open' : pick(['happy', 'stern'] as const),
    mouth: chance(0.6) ? 'smile' : pick(['grin', 'flat'] as const),
    beard: chance(0.08),
    glasses: chance(0.15),
    ...(chance(0.25) ? { shorts: true } : {}),
  };
}
