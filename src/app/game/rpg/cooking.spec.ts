import { describe, expect, it } from 'vitest';
import { healAtCenter, whiteout } from './battle-outcome';
import { canCook, cook, mealOf, mealStats, missingFor, playWithTeam } from './cooking';
import { happinessOf } from './happiness';
import { makePartyMon } from './party';
import type { RpgSave } from './rpg-types';
import { defaultSave } from './save';

const save = (patch: Partial<RpgSave> = {}): RpgSave => ({
  ...defaultSave('Red', false, 1),
  party: [makePartyMon('charmander', 4, 10, 30), { ...makePartyMon('pidgey', 16, 8, 24), currentHp: 0 }],
  bag: { 'cheri-berry': 2, 'oran-berry': 2 },
  ...patch,
});
const stats = { hp: 100, attack: 100, defense: 100, 'special-attack': 100, 'special-defense': 100, speed: 100 };
const DAY = '2026-05-02';

describe('cooking', () => {
  it('uses the berries up and says what is missing', () => {
    expect(missingFor(save(), 'stew')).toEqual([]);
    expect(missingFor(save(), 'compote')).toEqual([{ item: 'pecha-berry', qty: 3 }]);
    expect(cook(save(), 'compote', DAY)).toBeNull();
    const r = cook(save(), 'stew', DAY)!;
    expect(r.save.bag).toEqual({ 'cheri-berry': 1 });
    expect(canCook(r.save, 'skewer')).toBe(false);
    expect(mealOf(r.save)?.name).toBe('Trail Stew');
  });

  it('warms friendship once a day, only for the standing, also with the clock set back', () => {
    const first = cook(save({ bag: { 'cheri-berry': 8 } }), 'skewer', DAY)!;
    expect(first.befriended).toBe(true);
    expect(first.save.party.map(happinessOf)).toEqual([78, 70]);
    expect(cook(first.save, 'skewer', DAY)!.befriended).toBe(false);
    expect(cook(first.save, 'skewer', '2026-05-01')!.befriended).toBe(false);
    expect(cook(first.save, 'skewer', '2026-05-03')!.befriended).toBe(true);
  });

  it('lets the whole team play once a day', () => {
    const played = playWithTeam(save(), DAY)!;
    expect(played.party.map(happinessOf)).toEqual([74, 74]);
    expect(playWithTeam(played, DAY)).toBeNull();
    expect(playWithTeam(played, '2026-05-01')).toBeNull();
    expect(playWithTeam(save({ party: [] }), DAY)).toBeNull();
  });

  it('boosts stats but never HP', () => {
    expect(mealStats(stats, save({ camp: { meal: 'skewer' } }))).toEqual({ ...stats, attack: 108, 'special-attack': 108 });
    expect(mealStats(stats, save({ camp: { meal: 'salad' } }))).toEqual({ ...stats, speed: 110 });
    expect(mealStats(stats, save())).toBe(stats);
  });

  it('ends with a Center visit or a wipe, while the day stays claimed', () => {
    const fed = cook(save(), 'skewer', DAY)!.save;
    for (const after of [healAtCenter(fed), whiteout(fed)]) {
      expect(mealOf(after)).toBeNull();
      expect(after.camp).toEqual({ fed: DAY });
    }
  });
});
