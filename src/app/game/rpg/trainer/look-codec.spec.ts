import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../../core/utils/rng';
import { defaultSave, sanitizeSave } from '../save';
import {
  CLOTHES_COLORS,
  EYE_COLORS,
  HAIR_COLORS,
  randomLook,
  sameLook,
  sanitizeLook,
  SKIN_SWATCHES,
} from './look-codec';

const look = () => randomLook(new SeededRng('spec'));

describe('look codec', () => {
  it('offers the curated palettes', () => {
    expect([SKIN_SWATCHES.length, HAIR_COLORS.length, CLOTHES_COLORS.length, EYE_COLORS.length]).toEqual([
      6, 10, 12, 5,
    ]);
    for (const list of [SKIN_SWATCHES, HAIR_COLORS, CLOTHES_COLORS, EYE_COLORS]) {
      expect(new Set(list.map((s) => s.name)).size).toBe(list.length);
      for (const s of list) expect(s.hex).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('keeps every random look valid, and the same dice give the same look', () => {
    const rng = new SeededRng(1);
    for (let i = 0; i < 300; i++) {
      const l = randomLook(rng);
      expect(sanitizeLook(l)).toEqual(l);
    }
    expect(randomLook(new SeededRng(5))).toEqual(randomLook(new SeededRng(5)));
  });

  it('drops unknown fields and normalises colours', () => {
    const out = sanitizeLook({ ...look(), skin: '#FBD9BD', pack: null, evil: '<script>' })!;
    expect(out.skin).toBe('#fbd9bd');
    expect(out.pack).toBeNull();
    expect('evil' in out).toBe(false);
  });

  it('refuses hostile and broken looks', () => {
    for (const bad of [null, 1, 'x', [], {}, Object.create(look()) as unknown]) {
      expect(sanitizeLook(bad)).toBeNull();
    }
    const fields: Record<string, unknown> = {
      skin: 'url(javascript:alert(1))',
      hairColor: '#fff',
      topColor: '#12345g',
      shirtColor: '#ffffff;x:y',
      hair: 'constructor',
      hat: '__proto__',
      top: 3,
      eyes: 'closed',
      mouth: undefined,
      pack: 'none',
      beard: 'yes',
      glasses: 1,
    };
    for (const [key, value] of Object.entries(fields)) {
      expect(sanitizeLook({ ...look(), [key]: value }), key).toBeNull();
    }
  });

  it('keeps short trousers, and reads a missing flag as long ones', () => {
    expect(sanitizeLook({ ...look(), shorts: true })!.shorts).toBe(true);
    expect('shorts' in sanitizeLook({ ...look(), shorts: false })!).toBe(false);
    expect(sanitizeLook({ ...look(), shorts: 'yes' })).toBeNull();
    const { shorts: _, ...long } = look();
    expect(sameLook(long, { ...long, shorts: false })).toBe(true);
    expect(sameLook(long, { ...long, shorts: true })).toBe(false);
  });

  it('tells looks apart', () => {
    const a = look();
    expect(sameLook(a, { ...a })).toBe(true);
    expect(sameLook(a, { ...a, glasses: !a.glasses })).toBe(false);
  });
});

describe('the look in a save', () => {
  const stored = (extra: object) => JSON.parse(JSON.stringify({ ...defaultSave('Ash', false, 1), ...extra }));

  it('loads an old save without one and keeps its preset key', () => {
    const out = sanitizeSave(stored({ appearance: 'girl' }))!;
    expect(out.appearance).toBe('girl');
    expect('look' in out).toBe(false);
  });

  it('keeps a designed look and repairs nothing else', () => {
    expect(sanitizeSave(stored({ look: look() }))!.look).toEqual(look());
  });

  it('drops a hostile look, not the adventure', () => {
    const out = sanitizeSave(stored({ look: { ...look(), hair: '<img>' }, money: 77 }))!;
    expect('look' in out).toBe(false);
    expect(out.money).toBe(77);
  });
});
