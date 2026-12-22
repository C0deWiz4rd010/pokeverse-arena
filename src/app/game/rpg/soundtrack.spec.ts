import { describe, expect, it } from 'vitest';
import { MAPS } from './maps';
import type { BattleSetup } from './rpg-types';
import { trackFor } from './soundtrack';

const wild: BattleSetup = { kind: 'wild', foeSpecies: 'rattata', foeLevel: 3, foeCatchRate: 255 };

describe('soundtrack', () => {
  it('plays the title tune before an adventure is loaded', () => {
    expect(trackFor({ title: true, map: 'route-1', battle: null })).toBe('title');
    expect(trackFor({ title: false, map: undefined, battle: null })).toBe('title');
  });

  it('follows the place, with the village tune as default', () => {
    const at = (map: string) => trackFor({ title: false, map, battle: null });
    expect([at('home-town'), at('center'), at('route-1'), at('cave'), at('mistfall')]).toEqual([
      'town',
      'town',
      'route',
      'cave',
      'mist',
    ]);
  });

  it('knows every wild area and gym', () => {
    for (const m of Object.values(MAPS)) {
      const t = trackFor({ title: false, map: m.id, battle: null });
      if (/^(route|cave|gym\d?$|elite)/.test(m.id)) expect(t, m.id).not.toBe('town');
    }
  });

  it('saves the big tune for leaders and the champion', () => {
    const fight = (battle: BattleSetup) => trackFor({ title: false, map: 'gym', battle });
    expect(fight(wild)).toBe('battle');
    expect(fight({ ...wild, kind: 'trainer', badge: 'Leaf Badge' })).toBe('boss');
    expect(fight({ ...wild, kind: 'trainer', ending: 'x' })).toBe('boss');
  });
});
