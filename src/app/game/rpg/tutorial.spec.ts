import { describe, expect, it } from 'vitest';
import { makePartyMon } from './party';
import type { RpgSave } from './rpg-types';
import { defaultSave } from './save';
import { asLessonState, hasBattled, lessonHint, shouldTeach, type LessonId, type LessonView } from './tutorial';

const view = (v: Partial<LessonView> = {}): LessonView => ({
  menu: 'main',
  turns: 1,
  wild: true,
  forced: false,
  hpPct: 100,
  foeHpPct: 100,
  hasPotion: true,
  hasBall: true,
  canCatch: true,
  ...v,
});
const hint = (v: Partial<LessonView>, ...seen: LessonId[]) => lessonHint(view(v), new Set(seen));

describe('lessonHint', () => {
  it('points to Fight first and explains the moves next', () => {
    expect(hint({ turns: 0 })).toMatchObject({ id: 'start', mark: 'fight' });
    expect(hint({ turns: 0, menu: 'fight' })).toMatchObject({ id: 'moves', mark: null });
    expect(hint({})).toBeNull();
  });

  it('suggests a Potion only when hurt and only with one in the Bag', () => {
    expect(hint({ hpPct: 35 })).toMatchObject({ id: 'potion', mark: 'bag' });
    expect(hint({ hpPct: 36 })).toBeNull();
    expect(hint({ hpPct: 10, hasPotion: false })).toBeNull();
    expect(hint({ hpPct: 10, menu: 'bag' })).toBeNull();
  });

  it('suggests a ball only for a tired wild Pokémon that may be caught', () => {
    expect(hint({ foeHpPct: 50 })).toMatchObject({ id: 'catch', mark: 'bag' });
    expect(hint({ foeHpPct: 51 })).toBeNull();
    expect(hint({ foeHpPct: 20, wild: false })).toBeNull();
    expect(hint({ foeHpPct: 20, hasBall: false })).toBeNull();
    expect(hint({ foeHpPct: 20, canCatch: false })).toBeNull();
  });

  it('puts the most pressing hint first and leaves out what was seen', () => {
    const tight = { turns: 0, hpPct: 20, foeHpPct: 20 };
    expect(hint({ ...tight, menu: 'pokemon', forced: true })?.id).toBe('switch');
    expect(hint(tight)?.id).toBe('potion');
    expect(hint(tight, 'potion')?.id).toBe('catch');
    expect(hint(tight, 'potion', 'catch')?.id).toBe('start');
    expect(hint(tight, 'potion', 'catch', 'start')).toBeNull();
  });
});

describe('shouldTeach', () => {
  it('teaches newcomers unasked, anyone who asked, and nobody twice', () => {
    expect(shouldTeach(null, false)).toBe(true);
    expect(shouldTeach(null, true)).toBe(false);
    expect(shouldTeach('wanted', true)).toBe(true);
    expect(shouldTeach('done', false)).toBe(false);
  });

  it('accepts only its own values from storage', () => {
    expect(asLessonState('wanted')).toBe('wanted');
    expect(asLessonState('done')).toBe('done');
    for (const bad of [null, true, 1, 'yes', {}]) expect(asLessonState(bad)).toBeUndefined();
  });
});

describe('hasBattled', () => {
  const fresh: RpgSave = {
    ...defaultSave('Mia', false, 1),
    party: [makePartyMon('charmander', 4, 5, 20)],
    seen: [4],
    caught: [4],
    flags: { starter: true, 'first-battle': true },
  };

  it('is false for a new adventure, with or without a partner', () => {
    expect(hasBattled(defaultSave('Mia', false, 1))).toBe(false);
    expect(hasBattled(fresh)).toBe(false);
  });

  it.each<[string, Partial<RpgSave>]>([
    ['an opponent met', { seen: [4, 19] }],
    ['a catch', { caught: [4, 19], seen: [4, 19] }],
    ['XP', { party: [{ ...fresh.party[0]!, xp: 130 }] }],
    ['a level', { party: [{ ...fresh.party[0]!, level: 6 }] }],
    ['a badge', { badges: ['Hive Badge'] }],
    ['a beaten trainer', { flags: { 'beat-mia': true } }],
    ['a partner lost', { nuzlocke: { fallen: [{}], usedEncounters: [] } as unknown as RpgSave['nuzlocke'] }],
  ])('is true after %s', (_, trace) => {
    expect(hasBattled({ ...fresh, ...trace })).toBe(true);
  });
});
